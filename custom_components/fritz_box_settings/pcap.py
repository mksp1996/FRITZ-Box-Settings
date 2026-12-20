"""A small reader for pcap files: filter a capture to one device and summarize what is in it.

Only what the panel needs: Ethernet frames (also with a VLAN tag), ARP, IPv4 and IPv6 with TCP or
UDP, the names asked for in DNS queries, and what tells the name behind an address: DNS answers
and the server name of a TLS connection. Anything else is counted but not looked into.
"""

from __future__ import annotations

from collections import Counter
from collections.abc import Iterator
from dataclasses import dataclass, field
import ipaddress
from pathlib import Path
import re
import struct

LINKTYPE_ETHERNET = 1
LINKTYPE_RAW = 101
# 12 and 14 are the numbers older systems gave raw IP; the box uses 14 on its routing interfaces
RAW_LINKTYPES = (12, 14, LINKTYPE_RAW)
# magic number -> (byte order, nanosecond timestamps, records with 8 more bytes)
# The last two are the "modified tcpdump" format the FRITZ!Box streams; Wireshark reads it too.
MAGICS = {
    b"\xd4\xc3\xb2\xa1": ("<", False, False),
    b"\xa1\xb2\xc3\xd4": (">", False, False),
    b"\x4d\x3c\xb2\xa1": ("<", True, False),
    b"\xa1\xb2\x3c\x4d": (">", True, False),
    b"\x34\xcd\xb2\xa1": ("<", False, True),
    b"\xa1\xb2\xcd\x34": (">", False, True),
}
ETH_IPV4 = 0x0800
ETH_ARP = 0x0806
ETH_VLAN = 0x8100
ETH_IPV6 = 0x86DD
ETH_PPPOE = 0x8864
PPP_IPV4 = 0x0021
PPP_IPV6 = 0x0057
PROTO_TCP = 6
PROTO_UDP = 17
MAX_FLOWS = 200_000
MAX_DNS = 5_000
MAX_NAMES = 20_000  # addresses a name or a sender is kept for
# a sender of global IPv6 addresses from more networks than this forwards them: it is a router
ROUTER_NETWORKS = 3
# what a file says a name is gets shown: only what a host name can be
HOST_RE = re.compile(r"(?=.{1,253}$)[a-z0-9_-]+(\.[a-z0-9_-]+)*")
DNS_A, DNS_AAAA = 1, 28


class PcapError(ValueError):
    """The file is not a pcap this module can read."""


@dataclass
class Packet:
    time: float
    length: int
    data: bytes
    raw: bytes  # the record as it is in the file, header included


@dataclass
class Frame:
    """What is known about one packet."""

    src_mac: str | None = None
    dst_mac: str | None = None
    src_ip: str | None = None
    dst_ip: str | None = None
    protocol: str = "other"  # tcp, udp, arp, icmp, other
    src_port: int | None = None
    dst_port: int | None = None
    payload: bytes = b""
    unknown: str = ""  # what a packet of the kind "other" is, for the report


@dataclass
class Summary:
    packets: int = 0
    bytes: int = 0
    seconds: float = 0.0
    protocols: Counter = field(default_factory=Counter)
    flows: Counter = field(default_factory=Counter)
    flow_packets: Counter = field(default_factory=Counter)
    dns: Counter = field(default_factory=Counter)
    # what the file tells about names: by address from DNS answers, by conversation from TLS
    resolved: dict[str, str] = field(default_factory=dict)
    servers: dict[tuple, tuple[str, str]] = field(default_factory=dict)  # flow -> (address, name)
    senders: dict[str, str] = field(default_factory=dict)  # IPv6 address -> MAC it was sent from
    routers: set[str] = field(default_factory=set)  # MACs that send for many networks
    unknown: Counter = field(default_factory=Counter)


def _mac(raw: bytes) -> str:
    return ":".join(f"{b:02x}" for b in raw)


class Reader:
    """Reads the packets of a pcap file one after the other."""

    def __init__(self, path: Path) -> None:
        self.path = path
        with path.open("rb") as handle:
            head = handle.read(24)
        if len(head) < 24 or head[:4] not in MAGICS:
            raise PcapError("not a pcap file")
        self.order, self.nano, self.extended = MAGICS[head[:4]]
        self.header = head
        self.linktype = struct.unpack(f"{self.order}I", head[20:24])[0]

    def packets(self) -> Iterator[Packet]:
        record = struct.Struct(f"{self.order}IIII")
        size = 24 if self.extended else 16  # ifindex, protocol, packet type and padding follow
        with self.path.open("rb") as handle:
            handle.seek(24)
            while head := handle.read(size):
                if len(head) < size:
                    return
                seconds, fraction, captured, length = record.unpack(head[:16])
                data = handle.read(captured)
                if len(data) < captured:
                    return  # a capture that was cut off in the middle of a packet
                time = seconds + fraction / (1e9 if self.nano else 1e6)
                yield Packet(time, length, data, head + data)


def parse_frame(linktype: int, data: bytes) -> Frame:
    """Look into a packet as far as the headers go; an unknown shape is "other"."""
    frame = Frame()
    offset = 0
    ethertype = None
    if linktype == LINKTYPE_ETHERNET:
        if len(data) < 14:
            return frame
        frame.dst_mac, frame.src_mac = _mac(data[0:6]), _mac(data[6:12])
        ethertype = struct.unpack(">H", data[12:14])[0]
        offset = 14
        while ethertype == ETH_VLAN and len(data) >= offset + 4:
            ethertype = struct.unpack(">H", data[offset + 2 : offset + 4])[0]
            offset += 4
    elif linktype in RAW_LINKTYPES and data:
        ethertype = ETH_IPV4 if data[0] >> 4 == 4 else ETH_IPV6
    else:
        frame.unknown = f"linktype {linktype}"
        return frame
    if ethertype == ETH_PPPOE and len(data) >= offset + 8:
        # a PPPoE session (the internet connection of a DSL line): 6 bytes, then the PPP protocol
        ppp = struct.unpack(">H", data[offset + 6 : offset + 8])[0]
        offset += 8
        ethertype = {PPP_IPV4: ETH_IPV4, PPP_IPV6: ETH_IPV6}.get(ppp, ethertype)
    if ethertype == ETH_ARP:
        frame.protocol = "arp"
        if len(data) >= offset + 28:
            frame.src_ip = str(ipaddress.IPv4Address(data[offset + 14 : offset + 18]))
            frame.dst_ip = str(ipaddress.IPv4Address(data[offset + 24 : offset + 28]))
        return frame
    if ethertype == ETH_IPV4 and len(data) >= offset + 20:
        header = (data[offset] & 0x0F) * 4
        proto = data[offset + 9]
        frame.src_ip = str(ipaddress.IPv4Address(data[offset + 12 : offset + 16]))
        frame.dst_ip = str(ipaddress.IPv4Address(data[offset + 16 : offset + 20]))
        _transport(frame, proto, data, offset + header)
    elif ethertype == ETH_IPV6 and len(data) >= offset + 40:
        proto = data[offset + 6]
        frame.src_ip = str(ipaddress.IPv6Address(data[offset + 8 : offset + 24]))
        frame.dst_ip = str(ipaddress.IPv6Address(data[offset + 24 : offset + 40]))
        _transport(frame, proto, data, offset + 40)
    else:
        frame.unknown = f"ethertype 0x{ethertype:04x}"
    return frame


def _transport(frame: Frame, proto: int, data: bytes, offset: int) -> None:
    if proto in (PROTO_TCP, PROTO_UDP) and len(data) >= offset + 8:
        frame.protocol = "tcp" if proto == PROTO_TCP else "udp"
        frame.src_port, frame.dst_port = struct.unpack(">HH", data[offset : offset + 4])
        header = (
            8
            if proto == PROTO_UDP
            else ((data[offset + 12] >> 4) * 4 if len(data) > offset + 12 else 20)
        )
        frame.payload = data[offset + header :]
    elif proto in (1, 58):
        frame.protocol = "icmp"


def dns_query(payload: bytes) -> str | None:
    """The name a DNS query asks for, or None if the payload is not a query."""
    if len(payload) < 13 or payload[2] & 0x80 or struct.unpack(">H", payload[4:6])[0] < 1:
        return None
    labels = []
    at = 12
    while at < len(payload):
        size = payload[at]
        if size == 0:
            break
        if size & 0xC0 or at + 1 + size > len(payload):
            return None
        labels.append(payload[at + 1 : at + 1 + size].decode("ascii", "replace"))
        at += 1 + size
    return ".".join(labels).lower() or None


def _host_name(raw: str) -> str | None:
    name = raw.lower()
    return name if HOST_RE.fullmatch(name) else None


def _skip_name(payload: bytes, at: int) -> int:
    """Where what follows a name of a DNS message begins."""
    while at < len(payload):
        size = payload[at]
        if size == 0:
            return at + 1
        if size & 0xC0:
            return at + 2  # a pointer ends the name
        at += 1 + size
    return len(payload)


def dns_answers(payload: bytes) -> list[tuple[str, str]]:
    """(address, name asked for) of the addresses a DNS answer gives; [] if it is none.

    The name is the one of the question, not the one a chain of aliases ends at.
    """
    if len(payload) < 13 or not payload[2] & 0x80:
        return []
    questions, answers = struct.unpack(">HH", payload[4:8])
    if questions != 1 or not answers:
        return []
    labels = []
    at = 12
    while at < len(payload) and (size := payload[at]):
        if size & 0xC0 or at + 1 + size > len(payload):
            return []
        labels.append(payload[at + 1 : at + 1 + size].decode("ascii", "replace"))
        at += 1 + size
    name = _host_name(".".join(labels))
    if name is None:
        return []
    at += 5  # the end of the name, type and class
    found = []
    for _ in range(min(answers, 50)):
        at = _skip_name(payload, at)
        if at + 10 > len(payload):
            break
        kind, _class, _ttl, length = struct.unpack(">HHIH", payload[at : at + 10])
        data = payload[at + 10 : at + 10 + length]
        at += 10 + length
        if kind == DNS_A and len(data) == 4:
            found.append((str(ipaddress.IPv4Address(data)), name))
        elif kind == DNS_AAAA and len(data) == 16:
            found.append((str(ipaddress.IPv6Address(data)), name))
    return found


def tls_server_name(payload: bytes) -> str | None:
    """The server a TLS ClientHello asks for, or None.

    A hello may be longer than one packet; what of it stands in this one is read.
    """
    # a handshake record that begins a ClientHello
    if len(payload) < 44 or payload[0] != 0x16 or payload[1] != 0x03 or payload[5] != 0x01:
        return None
    at = 43  # record and handshake header, version and random
    try:
        at += 1 + payload[at]  # session id
        at += 2 + struct.unpack(">H", payload[at : at + 2])[0]  # cipher suites
        at += 1 + payload[at]  # compression methods
        at += 2  # length of the extensions
        while at + 4 <= len(payload):
            kind, length = struct.unpack(">HH", payload[at : at + 4])
            at += 4
            if kind == 0:  # server_name: list length, type 0 (host), name length, name
                if payload[at + 2] != 0:
                    return None
                size = struct.unpack(">H", payload[at + 3 : at + 5])[0]
                raw = payload[at + 5 : at + 5 + size]
                return _host_name(raw.decode("ascii", "replace")) if len(raw) == size else None
            at += length
    except (IndexError, struct.error):
        return None
    return None


def stats(path: Path) -> tuple[int, float | None, float | None]:
    """How many packets a capture holds and the times of the first and the last one.

    Cheap even for a big file: only the record headers are read, the packets are skipped.
    """
    reader = Reader(path)
    record = struct.Struct(f"{reader.order}IIII")
    size = 24 if reader.extended else 16
    total = path.stat().st_size
    count = 0
    first = last = None
    with path.open("rb") as handle:
        position = 24
        while position + size <= total:
            handle.seek(position)
            seconds, fraction, captured, _length = record.unpack(handle.read(16))
            if position + size + captured > total:
                break  # cut off in the middle of a packet
            last = seconds + fraction / (1e9 if reader.nano else 1e6)
            first = last if first is None else first
            count += 1
            position += size + captured
    return count, first, last


def filter_device(source: Path, target: Path, mac: str, ips: set[str]) -> int:
    """Write the packets of one device (by its MAC or one of its IP addresses); returns how many."""
    reader = Reader(source)
    kept = 0
    with target.open("wb") as out:
        out.write(reader.header)
        for packet in reader.packets():
            frame = parse_frame(reader.linktype, packet.data)
            if mac in (frame.src_mac, frame.dst_mac) or ips & {frame.src_ip, frame.dst_ip}:
                out.write(packet.raw)
                kept += 1
    return kept


def _server_port(frame: Frame) -> int | None:
    """The port that names the service: the lower one, the way services use low numbers."""
    ports = [p for p in (frame.src_port, frame.dst_port) if p is not None]
    return min(ports) if ports else None


def summarize(path: Path) -> Summary:
    """Count a capture: protocols, the conversations by volume and the names asked for."""
    reader = Reader(path)
    summary = Summary()
    networks: dict[str, set[str]] = {}
    first = last = None
    for packet in reader.packets():
        summary.packets += 1
        summary.bytes += packet.length
        first = packet.time if first is None else first
        last = packet.time
        frame = parse_frame(reader.linktype, packet.data)
        summary.protocols[frame.protocol] += 1
        if frame.protocol == "other" and frame.unknown:
            summary.unknown[frame.unknown] += 1
        if frame.src_ip and frame.dst_ip and len(summary.flows) < MAX_FLOWS:
            pair = sorted((frame.src_ip, frame.dst_ip))
            key = (pair[0], pair[1], frame.protocol, _server_port(frame))
            summary.flows[key] += packet.length
            summary.flow_packets[key] += 1
            if frame.protocol == "tcp" and len(summary.servers) < MAX_NAMES:
                if name := tls_server_name(frame.payload):
                    summary.servers[key] = (frame.dst_ip, name)
        if frame.src_mac and frame.src_ip and ":" in frame.src_ip:
            _note_sender(summary, networks, frame.src_mac, frame.src_ip)
        if frame.protocol == "udp" and frame.src_port == 53:
            for address, name in dns_answers(frame.payload):
                if len(summary.resolved) < MAX_NAMES:
                    summary.resolved[address] = name
        if frame.protocol == "udp" and frame.dst_port == 53 and len(summary.dns) < MAX_DNS:
            if name := dns_query(frame.payload):
                summary.dns[name] += 1
    if first is not None and last is not None:
        summary.seconds = round(last - first, 2)
    summary.routers = {mac for mac, seen in networks.items() if len(seen) > ROUTER_NETWORKS}
    return summary


def _note_sender(summary: Summary, networks: dict[str, set[str]], mac: str, address: str) -> None:
    if address not in summary.senders and len(summary.senders) < MAX_NAMES:
        summary.senders[address] = mac
        if ipaddress.IPv6Address(address).is_global:
            seen = networks.setdefault(mac, set())
            if len(seen) <= ROUTER_NETWORKS:
                seen.add(_network(address))


def _network(address: str) -> str:
    """The /64 network of an IPv6 address."""
    return str(ipaddress.IPv6Network(f"{address}/64", strict=False).network_address)


def macs(path: Path, *, senders: bool = True, receivers: bool = True) -> Counter[str]:
    """How often each unicast MAC address appears in a capture, as sender and/or as receiver.

    A sender can only appear on the interface it is connected to; a receiver can also be seen on
    others when the switch does not know it yet and floods the packet.
    """
    reader = Reader(path)
    seen: Counter[str] = Counter()
    for packet in reader.packets():
        frame = parse_frame(reader.linktype, packet.data)
        wanted = []
        if senders:
            wanted.append(frame.src_mac)
        if receivers:
            wanted.append(frame.dst_mac)
        for mac in wanted:
            # the lowest bit of the first octet marks broadcast and multicast
            if mac is not None and not int(mac[:2], 16) & 1:
                seen[mac] += 1
    return seen
