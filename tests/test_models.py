"""Parsers against the anonymised capture of a FRITZ!Box 7590 AX."""

import json

import pytest

from custom_components.fritz_box_settings.models import (
    Radio,
    _radios,
    is_private_mac,
    parse_filter_profiles,
    parse_hosts,
    parse_mesh,
    parse_rights,
)

from .conftest import BOX, FIXTURES, LAN, OFFLINE, WLAN, FakeClient


def test_hosts_and_mesh():
    client = FakeClient()
    hosts = {h.mac: h for h in client.hosts}

    assert len(hosts) == 8
    assert hosts[WLAN].active and hosts[WLAN].interface_type == "802.11"
    assert not hosts[OFFLINE].active and hosts[OFFLINE].interface_type is None

    mesh = client.mesh
    assert mesh.master.mac == BOX
    assert {n.role for n in mesh.nodes.values()} == {"master", "slave"}
    assert mesh.links[WLAN].link_type == "WLAN"
    assert mesh.links[WLAN].ap_name == "FRITZ!Repeater 1200 AX"
    assert mesh.links[LAN].link_type == "LAN" and mesh.links[LAN].ap_uid == mesh.master.uid
    assert OFFLINE not in mesh.links


def test_rights_and_private_mac():
    rights = parse_rights(
        "<rights><path>BoxAdmin</path><access>readwrite</access>"
        "<path>Phone</path><access>none</access></rights>"
    )
    assert rights == {"BoxAdmin": "readwrite", "Phone": "none"}
    assert is_private_mac("3a:2a:f4:a1:b2:c3")
    assert not is_private_mac("3c:2a:f4:a1:b2:c3")


def test_signal_rates_band_and_network_name_of_a_wlan_link():
    mesh = FakeClient().mesh

    wlan = mesh.links[WLAN]
    assert wlan.signal_dbm is not None and -100 < wlan.signal_dbm < 0
    assert wlan.rate_download > 0 and wlan.rate_upload > 0
    assert wlan.band in ("2_4ghz", "5ghz") and wlan.ssid

    lan = mesh.links[LAN]
    assert lan.signal_dbm is None and lan.band is None and lan.ssid is None
    assert lan.rate_download >= 100


def test_hosts_skip_entries_with_an_invalid_mac():
    hosts = parse_hosts(
        "<List>"
        "<Item><MACAddress>not-a-mac</MACAddress></Item>"
        "<Item><MACAddress></MACAddress></Item>"
        "<Item><MACAddress>02:00:00:00:00:01</MACAddress>"
        "<X_AVM-DE_MACAddressList>junk,02:00:00:00:00:02</X_AVM-DE_MACAddressList></Item>"
        "<Item><MACAddress>02:00:00:00:00:03</MACAddress>"
        "<X_AVM-DE_MACAddressList>junk</X_AVM-DE_MACAddressList></Item>"
        "</List>"
    )

    assert [h.mac for h in hosts] == ["02:00:00:00:00:01", "02:00:00:00:00:03"]
    assert hosts[0].mac_list == ["02:00:00:00:00:02"]
    assert hosts[1].mac_list == ["02:00:00:00:00:03"]


@pytest.mark.parametrize(
    "raw",
    [
        {},
        {"nodes": None},
        {"nodes": "x"},
        {"nodes": [None, 1, "x", {}]},
        {"nodes": [{"uid": "n", "is_meshed": True, "device_mac_address": "junk"}]},
        {"nodes": [{"uid": "n", "node_interfaces": None}]},
        {"nodes": [{"uid": "n", "node_interfaces": [{"uid": "i", "node_links": None}]}]},
        {"nodes": [{"uid": "n", "node_interfaces": [{"uid": "i", "node_links": [{}, 3]}]}]},
        {
            "nodes": [
                {
                    "uid": "n",
                    "node_interfaces": [
                        {"uid": "i", "node_links": [{"uid": "l", "state": "CONNECTED"}]}
                    ],
                }
            ]
        },
    ],
)
def test_mesh_tolerates_unexpected_shapes(raw):
    mesh = parse_mesh(json.dumps(raw))

    assert mesh.links == {}
    assert mesh.nodes == {}


def test_mesh_rejects_something_that_is_no_object():
    with pytest.raises(ValueError, match="not a JSON object"):
        parse_mesh("[]")


def test_mesh_link_to_a_client_with_an_invalid_mac_is_dropped():
    raw = json.loads((FIXTURES / "mesh.json").read_text())
    for node in raw["nodes"]:
        if node.get("device_mac_address") == WLAN:
            node["device_mac_address"] = "junk"

    assert WLAN not in parse_mesh(json.dumps(raw)).links


def test_filter_profiles_are_read_loosely():
    xml = (
        "<List><Item><ProfileID>filtprof1</ProfileID><ProfileName>Standard</ProfileName></Item>"
        "<Item><ProfileID>filtprof2</ProfileID><Name>Kids</Name></Item>"
        "<Item><ID>filtprof3</ID></Item><Item><Other>x</Other></Item></List>"
    )

    assert parse_filter_profiles(xml) == {
        "filtprof1": "Standard",
        "filtprof2": "Kids",
        "filtprof3": "filtprof3",
    }
    assert parse_filter_profiles("") == {}
    assert parse_filter_profiles("not xml") == {}


def test_hosts_carry_their_access_profile():
    hosts = parse_hosts(
        "<List><Item><MACAddress>02:00:00:00:00:01</MACAddress>"
        "<X_AVM-DE_FilterProfileID>filtprof2</X_AVM-DE_FilterProfileID></Item></List>"
    )

    assert hosts[0].filter_profile == "filtprof2"


def test_hosts_say_whether_their_name_can_be_changed():
    xml = (
        "<List>"
        "<Item><MACAddress>02:00:00:00:00:01</MACAddress>"
        "<X_AVM-DE_FriendlyNameIsWriteable>1</X_AVM-DE_FriendlyNameIsWriteable></Item>"
        "<Item><MACAddress>02:00:00:00:00:02</MACAddress>"
        "<X_AVM-DE_FriendlyNameIsWriteable>0</X_AVM-DE_FriendlyNameIsWriteable></Item>"
        "<Item><MACAddress>02:00:00:00:00:03</MACAddress></Item></List>"
    )

    assert [h.name_writeable for h in parse_hosts(xml)] == [True, False, None]


def test_radios_of_the_access_points_by_band():
    mesh = FakeClient().mesh

    box = mesh.master.radios
    assert set(box) == {"2_4ghz", "5ghz"}
    assert (box["2_4ghz"].channel, box["2_4ghz"].utilization, box["2_4ghz"].noise_dbm) == (
        11,
        4,
        -86,
    )
    repeater = next(n for n in mesh.nodes.values() if n.role == "slave")
    assert repeater.radios["5ghz"].channel == 112
    assert repeater.radios["2_4ghz"].utilization == 19


def test_radios_ignore_what_is_not_a_number_and_what_is_not_the_own_network():
    node = {
        "node_interfaces": [
            {
                "type": "WLAN",
                "opmode": "AP",
                "current_channel": "x",
                "channel_utilization": True,
                "anpi": None,
                "current_channel_info": {"primary_freq": 2412000},
            },
            {
                "type": "WLAN",
                "opmode": "STATION",
                "current_channel_info": {"primary_freq": 5180000},
            },
            {"type": "WLAN", "opmode": "AP", "current_channel_info": {}},
            {"type": "LAN", "opmode": "AP", "current_channel_info": {"primary_freq": 5180000}},
        ]
    }

    assert _radios(node) == {"2_4ghz": Radio(None, None, None)}


def test_built_in_filter_profiles_are_named_after_their_type():
    xml = (
        "<FilterProfileList>"
        "<FilterProfile><FilterProfileID>filtprof2</FilterProfileID><Name></Name>"
        "<FilterProfileType>Guest</FilterProfileType></FilterProfile>"
        "<FilterProfile><FilterProfileID>filtprof1</FilterProfileID><Name></Name>"
        "<FilterProfileType>Standard</FilterProfileType></FilterProfile>"
        "<FilterProfile><FilterProfileID>filtprof3</FilterProfileID><Name></Name>"
        "<FilterProfileType>Unrestricted</FilterProfileType></FilterProfile>"
        "<FilterProfile><FilterProfileID>filtprof7301</FilterProfileID><Name>Samsung OTN</Name>"
        "<FilterProfileType>Personal</FilterProfileType></FilterProfile>"
        "<FilterProfile><FilterProfileID>filtprof9</FilterProfileID><Name></Name>"
        "<FilterProfileType>Personal</FilterProfileType></FilterProfile>"
        "</FilterProfileList>"
    )

    assert parse_filter_profiles(xml) == {
        "filtprof2": "Guest",
        "filtprof1": "Standard",
        "filtprof3": "Unrestricted",
        "filtprof7301": "Samsung OTN",
        "filtprof9": "filtprof9",
    }


def test_the_edit_form_of_a_device_says_whether_its_ip_is_fixed():
    from custom_components.fritz_box_settings.models import parse_ip_form

    def form(fixed, editable=True):
        return {
            "data": {
                "vars": {"dev": {"ipv4": {"editable": editable, "dhcp": {"alwaysSameIp": fixed}}}}
            }
        }

    assert parse_ip_form(form(True)) == {"fixed": True, "editable": True}
    assert parse_ip_form(form(False, False)) == {"fixed": False, "editable": False}
    assert parse_ip_form({"data": {"vars": {"dev": {}}}}) is None
    assert parse_ip_form(None) is None


def test_the_login_of_the_web_interface_answers_both_kinds_of_challenge():
    from custom_components.fritz_box_settings.api import web_login_response

    assert web_login_response("1234567z", "äbc") == "1234567z-9e224a41eeefa284df7bb0f26c2913e2"
    answer = web_login_response("2$10000$aabbccdd$2000$11223344", "geheim")
    assert answer.startswith("11223344$") and len(answer) == 9 + 64
    for odd in (
        "2$1$aabbccdd$2000$11223344",
        "2$10000$aabbccdd$1$11223344",
        "2$99999999$aabbccdd$2000$11223344",
    ):
        with pytest.raises(PermissionError):
            web_login_response(odd, "geheim")


def test_the_event_log_is_read_with_its_groups_and_limited():
    from custom_components.fritz_box_settings.models import parse_device_log

    xml = (
        "<Root>"
        "<Event><id>1</id><group>net</group><date>04.11.26</date><time>10:00:01</time>"
        "<msg>Internet connection established </msg></Event>"
        "<Event><id>2</id><group>wlan</group><date>04.11.26</date><time>09:00:00</time>"
        "<msg>Wi-Fi</msg></Event></Root>"
    )

    events = parse_device_log(xml)
    assert [e["group"] for e in events] == ["net", "wlan"]
    assert events[0]["msg"] == "Internet connection established"
    assert len(parse_device_log(xml, limit=1)) == 1


def test_the_capture_interfaces_are_read_from_the_page_without_the_buttons():
    from custom_components.fritz_box_settings.models import parse_capture_interfaces

    html = (
        "<table><tr><td>1. Internetverbindung</td><td>"
        '<button type="submit" name="start" id="uiStart_2-1" value="2-1">Start</button>'
        '<button type="submit" name="stop" value="2;1;x">Stopp</button></td></tr>'
        "<tr><td> lan </td><td>"
        '<button type="submit" name="start" value="1-lan">Start</button></td></tr>'
        "<tr><td>no start button here</td></tr></table>"
    )

    assert parse_capture_interfaces(html) == [
        {"id": "2-1", "label": "1. Internetverbindung"},
        {"id": "1-lan", "label": "lan"},
    ]


def test_only_the_interfaces_worth_offering_are_kept_and_grouped():
    from custom_components.fritz_box_settings.capture import curate_interfaces

    found = [
        {"id": i, "label": i}
        for i in (
            "1-traceDH0",
            "3-0",
            "1-vap0",
            "1-lan",
            "1-eth10",
            "1-eth2",
            "2-3",
            "2-1",
            "4-128",
            "1-vap0_r3",
            "1-guest",
            "1-wlan0",
            "1-wg0",
            "1-wg1",
            "1-xfrm",
        )
    ]

    offered = curate_interfaces(found)

    assert [(i["id"], i["group"]) for i in offered] == [
        ("2-1", "internet"),
        ("2-3", "internet"),
        ("1-eth2", "lan"),
        ("1-eth10", "lan"),
        ("1-lan", "lan"),
        ("1-guest", "wlan"),
        ("1-vap0", "wlan"),
        ("1-wg0", "vpn"),
        ("1-wg1", "vpn"),
        ("3-0", "routing"),
    ]


def test_the_wifi_devices_of_the_mesh_are_listed_with_their_band():
    from pathlib import Path

    from custom_components.fritz_box_settings.capture import wifi_bands
    from custom_components.fritz_box_settings.models import parse_mesh

    mesh = parse_mesh((Path(__file__).parent / "fixtures" / "mesh.json").read_text())
    wifi = {mac for mac, link in mesh.links.items() if link.link_type == "WLAN"}
    assert wifi  # the mesh of the fixture has devices on Wi-Fi, the type written in capitals

    bands = wifi_bands(mesh.links)

    assert set(bands) <= wifi
    assert bands
    assert set(bands.values()) <= {"2_4ghz", "5ghz", "6ghz"}

    # only the devices at one access point: the others are behind a repeater
    master = mesh.master.mac
    direct = wifi_bands(mesh.links, master)
    assert set(direct) <= set(bands)
    assert all(mesh.links[mac].ap_mac == master for mac in direct)
    behind = {mac for mac in bands if mesh.links[mac].ap_mac != master}
    assert not behind & set(direct)


def test_the_band_of_a_wifi_interface_is_decided_by_the_devices_seen_on_it():
    from custom_components.fritz_box_settings.capture import count_bands, decide_band

    bands = {"m1": "5ghz", "m2": "5ghz", "m3": "2_4ghz"}

    # the wired device and the unknown one do not vote
    assert count_bands({"m1": 9, "m2": 3, "m4": 40, "x": 1}, bands) == {"5ghz": 2}
    assert decide_band({"5ghz": 2}) == "5ghz"
    assert decide_band({"5ghz": 4, "2_4ghz": 1}) == "5ghz"  # 80 %
    assert decide_band({"5ghz": 3, "2_4ghz": 2}) is None  # mixed: no answer
    assert decide_band({"5ghz": 1}) is None  # one device is too little
    assert decide_band({}) is None


def test_the_radios_tell_network_name_width_security_and_the_guest_network():
    mesh = parse_mesh((FIXTURES / "mesh.json").read_text())

    box = mesh.master
    assert box.meshd_version == "8.207"
    assert box.radios["5ghz"].ssid == "name-16"
    assert box.radios["5ghz"].channel_width == "160 MHz"
    assert box.radios["5ghz"].security == "WPA2PSK"
    assert box.radios["2_4ghz"].channel_width == "40 MHz"
    assert box.radios["5ghz"].guest and box.radios["2_4ghz"].guest
    # a radio without a guest network says so
    node = {
        "node_interfaces": [
            {"type": "WLAN", "opmode": "AP", "current_channel_info": {"primary_freq": 5180000}}
        ]
    }
    assert _radios(node)["5ghz"].guest is False


def test_the_md5_answer_is_refused_for_a_box_that_knows_the_new_login():
    from custom_components.fritz_box_settings.api import web_login_response

    with pytest.raises(PermissionError):
        web_login_response("1234567z", "geheim", allow_md5=False)
    assert web_login_response("1234567z", "geheim") == web_login_response(
        "1234567z", "geheim", allow_md5=True
    )


def _mesh_node(uid, mac, role=None, interfaces=()):
    """A node of the mesh data; a role makes it a mesh node."""
    return {
        "uid": uid,
        "device_mac_address": mac,
        "device_name": uid,
        "is_meshed": role is not None,
        "mesh_role": role or "unknown",
        "node_interfaces": list(interfaces),
    }


def _mesh_interface(uid, mac, links=(), opmode=None):
    return {
        "uid": uid,
        "mac_address": mac,
        "type": "LAN",
        "opmode": opmode,
        "node_links": list(links),
    }


def _mesh_link(uid, one, if_one, two, if_two, kind="LAN", state="CONNECTED"):
    return {
        "uid": uid,
        "type": kind,
        "state": state,
        "node_1_uid": one,
        "node_interface_1_uid": if_one,
        "node_2_uid": two,
        "node_interface_2_uid": if_two,
    }


def test_a_repeater_listed_again_under_its_lan_mac_reaches_the_box():
    """The box names the cable of the repeater at a second entry with the MAC of its LAN."""
    cable = _mesh_link("l1", "box", "box-lan", "rep-lan-entry", "rep-lan-if")
    raw = {
        "nodes": [
            _mesh_node(
                "box",
                "02:00:00:00:01:00",
                "master",
                [_mesh_interface("box-lan", "02:00:00:00:01:01", [cable])],
            ),
            _mesh_node(
                "rep",
                "02:00:00:00:02:00",
                "slave",
                [_mesh_interface("rep-lan", "02:00:00:00:02:01")],
            ),
            _mesh_node(
                "rep-lan-entry",
                "02:00:00:00:02:01",
                None,
                [_mesh_interface("rep-lan-if", "02:00:00:00:02:01", [cable])],
            ),
        ]
    }
    mesh = parse_mesh(json.dumps(raw))
    repeater = mesh.node_by_mac("02:00:00:00:02:00")
    # the plain link sits on the other MAC, the way from the box finds it for the node
    assert "02:00:00:00:02:00" not in mesh.links
    uplink = mesh.uplink_of(repeater)
    assert uplink is not None
    assert uplink.link_type == "LAN"
    assert uplink.ap_mac == "02:00:00:00:01:00"
    assert mesh.uplink_of(mesh.master) is None


def test_a_repeater_behind_a_repeater_reaches_the_box_through_it():
    """Two repeaters on one cable: neither side is the box, the way from the box decides."""
    to_box = _mesh_link("l1", "box", "box-lan", "r1", "r1-lan")
    between = _mesh_link("l2", "r1", "r1-lan2", "r2", "r2-lan")
    wifi_too = _mesh_link("l3", "box", "box-lan", "r1", "r1-lan", kind="WLAN")
    raw = {
        "nodes": [
            _mesh_node(
                "box",
                "02:00:00:00:01:00",
                "master",
                [_mesh_interface("box-lan", "02:00:00:00:01:01", [to_box, wifi_too])],
            ),
            _mesh_node(
                "r1",
                "02:00:00:00:02:00",
                "slave",
                [
                    _mesh_interface("r1-lan", "02:00:00:00:02:01", [to_box, wifi_too]),
                    _mesh_interface("r1-lan2", "02:00:00:00:02:02", [between]),
                ],
            ),
            _mesh_node(
                "r2",
                "02:00:00:00:03:00",
                "slave",
                [_mesh_interface("r2-lan", "02:00:00:00:03:01", [between])],
            ),
        ]
    }
    mesh = parse_mesh(json.dumps(raw))
    first = mesh.uplink_of(mesh.node_by_mac("02:00:00:00:02:00"))
    second = mesh.uplink_of(mesh.node_by_mac("02:00:00:00:03:00"))
    # the cable counts before a Wi-Fi link to the same node
    assert (first.ap_mac, first.link_type) == ("02:00:00:00:01:00", "LAN")
    assert (second.ap_mac, second.link_type) == ("02:00:00:00:02:00", "LAN")
    assert second.ap_name == "r1"


def test_a_link_that_is_not_connected_is_no_uplink():
    cable = _mesh_link("l1", "box", "box-lan", "rep", "rep-lan", state="DISCONNECTED")
    raw = {
        "nodes": [
            _mesh_node(
                "box",
                "02:00:00:00:01:00",
                "master",
                [_mesh_interface("box-lan", "02:00:00:00:01:01", [cable])],
            ),
            _mesh_node(
                "rep",
                "02:00:00:00:02:00",
                "slave",
                [_mesh_interface("rep-lan", "02:00:00:00:02:01", [cable])],
            ),
        ]
    }
    mesh = parse_mesh(json.dumps(raw))
    assert mesh.uplink_of(mesh.node_by_mac("02:00:00:00:02:00")) is None


def _mlo_mesh(listed_as):
    """A phone with two links to a repeater; the box lists it under the address ``listed_as``."""
    five = _mesh_link("l5", "rep", "rep-5", "phone", "phone-5", kind="WLAN")
    six = _mesh_link("l6", "rep", "rep-6", "phone", "phone-6", kind="WLAN")
    five["max_data_rate_tx"], six["max_data_rate_tx"] = 1_441_000, 2_882_000
    ap_5 = {**_mesh_interface("rep-5", "02:00:00:00:02:05", [five]), "opmode": "AP"}
    ap_5["current_channel_info"] = {"primary_freq": 5_180_000}
    ap_6 = {**_mesh_interface("rep-6", "02:00:00:00:02:06", [six]), "opmode": "AP"}
    ap_6["current_channel_info"] = {"primary_freq": 5_955_000}
    phone = _mesh_node(
        "phone",
        listed_as,
        interfaces=[
            # the faster link first: the choice must not depend on the order
            _mesh_interface("phone-6", "02:00:00:00:03:06", [six], opmode="STATION"),
            _mesh_interface("phone-5", "02:00:00:00:03:05", [five], opmode="STATION"),
            _mesh_interface("phone-mld", "02:00:00:00:03:00", opmode="STATION_MLD"),
        ],
    )
    phone["metrics"] = {"wan_counters": {"bytes": {"rx": 10, "tx": 20}}}
    repeater = _mesh_node("rep", "02:00:00:00:02:00", "slave", [ap_6, ap_5])
    return parse_mesh(json.dumps({"nodes": [repeater, phone]}))


@pytest.mark.parametrize("listed_as", ["02:00:00:00:03:05", "02:00:00:00:03:00"])
def test_a_multi_link_device_is_found_by_its_mld_address(listed_as):
    """Wi-Fi 7: the box may list the device under the address of one link (issue #8)."""
    mesh = _mlo_mesh(listed_as)
    # one entry for the device, so that the access point does not count it twice
    assert list(mesh.links) == ["02:00:00:00:03:00"]
    link = mesh.links["02:00:00:00:03:00"]
    assert (link.ap_mac, link.band, link.max_rate_download) == (
        "02:00:00:00:02:00",
        "6ghz",
        2882.0,
    )
    assert link.multi_band
    assert mesh.traffic == {"02:00:00:00:03:00": (10, 20)}


@pytest.mark.parametrize("box_first", [True, False])
def test_a_repeater_with_two_wifi_links_shows_the_faster_one(box_first):
    """Which link stands first in the data must not decide."""
    slow = _mesh_link("l2", "box", "box-2", "rep", "rep-2", kind="WLAN")
    fast = _mesh_link("l5", "box", "box-5", "rep", "rep-5", kind="WLAN")
    # the rates as the box sees them: it sends to the repeater
    slow["max_data_rate_tx"], fast["max_data_rate_tx"] = 574_000, 2_402_000
    ap_2 = {**_mesh_interface("box-2", "02:00:00:00:01:02", [slow]), "opmode": "AP"}
    ap_2["current_channel_info"] = {"primary_freq": 2_412_000}
    ap_5 = {**_mesh_interface("box-5", "02:00:00:00:01:05", [fast]), "opmode": "AP"}
    ap_5["current_channel_info"] = {"primary_freq": 5_180_000}
    nodes = [
        _mesh_node("box", "02:00:00:00:01:00", "master", [ap_2, ap_5]),
        _mesh_node(
            "rep",
            "02:00:00:00:02:00",
            "slave",
            [
                _mesh_interface("rep-5", "02:00:00:00:02:05", [fast], opmode="REPEATER"),
                _mesh_interface("rep-2", "02:00:00:00:02:02", [slow], opmode="REPEATER"),
            ],
        ),
    ]
    mesh = parse_mesh(json.dumps({"nodes": nodes if box_first else nodes[::-1]}))
    uplink = mesh.uplink_of(mesh.node_by_mac("02:00:00:00:02:00"))
    assert (uplink.band, uplink.max_rate_download, uplink.multi_band) == ("5ghz", 2402.0, True)
    assert mesh.links["02:00:00:00:02:00"] == uplink


@pytest.mark.parametrize("box_first", [True, False])
def test_the_uplink_is_seen_from_the_repeater(box_first):
    """Band and name come from the access point, signal and rates from the repeater's side,
    whichever end of the link the box names first."""
    ends = [("box", "box-if"), ("rep", "rep-if")]
    link = _mesh_link("l", *ends[not box_first], *ends[box_first], kind="WLAN")
    # the box is node_1: it sends at "tx", and "tx_rcpi" is what the repeater receives
    near, far = ("tx", "rx") if box_first else ("rx", "tx")
    link[f"cur_data_rate_{near}"], link[f"cur_data_rate_{far}"] = 900_000, 100_000
    link["rx_rcpi" if box_first else "tx_rcpi"] = -40
    link["tx_rcpi" if box_first else "rx_rcpi"] = -70
    ap = {**_mesh_interface("box-if", "02:00:00:00:01:02", [link]), "opmode": "AP"}
    ap.update(current_channel_info={"primary_freq": 5_180_000}, ssid="home")
    station = _mesh_interface("rep-if", "02:00:00:00:02:05", [link], opmode="REPEATER")
    raw = {
        "nodes": [
            _mesh_node("box", "02:00:00:00:01:00", "master", [ap]),
            _mesh_node("rep", "02:00:00:00:02:00", "slave", [station]),
        ]
    }
    mesh = parse_mesh(json.dumps(raw))
    uplink = mesh.uplinks["02:00:00:00:02:00"]
    assert (uplink.band, uplink.ssid) == ("5ghz", "home")
    assert (uplink.rate_download, uplink.rate_upload) == (900.0, 100.0)
    # the same as the entry of the repeater as a client, which was right before
    assert uplink == mesh.links["02:00:00:00:02:00"]
    assert uplink.signal_dbm == -40


def _behind_a_switch(switch_on="box"):
    """A switch with a PC and a repeater on it, hanging on the box or on a Wi-Fi repeater."""
    to_top = _mesh_link("l1", switch_on, "top-if", "switch", "sw-1")
    to_pc = _mesh_link("l2", "switch", "sw-2", "pc", "pc-if")
    to_rep = _mesh_link("l3", "switch", "sw-3", "rep", "rep-if")
    air = _mesh_link("l4", "box", "box-air", "air", "air-if", kind="WLAN")
    top = _mesh_interface("top-if", "02:00:00:00:09:01", [to_top])
    nodes = [
        _mesh_node(
            "box",
            "02:00:00:00:01:00",
            "master",
            [{**_mesh_interface("box-air", "02:00:00:00:01:05", [air]), "opmode": "AP"}]
            + ([top] if switch_on == "box" else []),
        ),
        _mesh_node(
            "air",
            "02:00:00:00:04:00",
            "slave",
            [_mesh_interface("air-if", "02:00:00:00:04:05", [air])]
            + ([top] if switch_on == "air" else []),
        ),
        _mesh_node(
            "switch",
            "02:00:00:00:05:00",
            interfaces=[
                _mesh_interface("sw-1", "02:00:00:00:05:01", [to_top]),
                _mesh_interface("sw-2", "02:00:00:00:05:02", [to_pc]),
                _mesh_interface("sw-3", "02:00:00:00:05:03", [to_rep]),
            ],
        ),
        _mesh_node(
            "pc",
            "02:00:00:00:06:00",
            interfaces=[_mesh_interface("pc-if", "02:00:00:00:06:00", [to_pc])],
        ),
        _mesh_node(
            "rep",
            "02:00:00:00:02:00",
            "slave",
            [_mesh_interface("rep-if", "02:00:00:00:02:01", [to_rep])],
        ),
    ]
    return nodes


@pytest.mark.parametrize(
    ("switch_on", "top"), [("box", "02:00:00:00:01:00"), ("air", "02:00:00:00:04:00")]
)
@pytest.mark.parametrize("backwards", [False, True])
def test_what_hangs_on_a_switch_belongs_to_the_node_the_switch_hangs_on(switch_on, top, backwards):
    nodes = _behind_a_switch(switch_on)
    mesh = parse_mesh(json.dumps({"nodes": nodes[::-1] if backwards else nodes}))
    for mac in ("02:00:00:00:06:00", "02:00:00:00:05:00"):
        link = mesh.links[mac]
        assert (link.ap_mac, link.link_type) == (top, "LAN")
    uplink = mesh.uplink_of(mesh.node_by_mac("02:00:00:00:02:00"))
    assert (uplink.ap_mac, uplink.link_type) == (top, "LAN")


def test_a_device_with_two_cables_is_no_switch():
    """Two network cards, or a link the box has not dropped yet: the repeater stays on Wi-Fi."""
    nodes = _behind_a_switch()
    box, air = nodes[0], nodes[1]
    to_box = _mesh_link("c1", "box", "box-lan", "lap", "lap-1")
    to_air = _mesh_link("c2", "air", "air-lan", "lap", "lap-2")
    box["node_interfaces"].append(_mesh_interface("box-lan", "02:00:00:00:01:01", [to_box]))
    air["node_interfaces"][0]["opmode"] = "REPEATER"
    air["node_interfaces"].append(_mesh_interface("air-lan", "02:00:00:00:04:01", [to_air]))
    laptop = _mesh_node(
        "lap",
        "02:00:00:00:07:00",
        interfaces=[
            _mesh_interface("lap-1", "02:00:00:00:07:00", [to_box]),
            _mesh_interface("lap-2", "02:00:00:00:07:01", [to_air]),
        ],
    )
    mesh = parse_mesh(json.dumps({"nodes": [box, air, laptop]}))
    uplink = mesh.uplink_of(mesh.node_by_mac("02:00:00:00:04:00"))
    assert (uplink.ap_mac, uplink.link_type) == ("02:00:00:00:01:00", "WLAN")


def test_a_switch_does_not_replace_the_wifi_link_of_a_repeater():
    nodes = _behind_a_switch()
    air = nodes[1]
    air["node_interfaces"][0]["opmode"] = "REPEATER"
    cable = _mesh_link("c", "switch", "sw-4", "air", "air-lan")
    air["node_interfaces"].append(_mesh_interface("air-lan", "02:00:00:00:04:01", [cable]))
    switch = next(n for n in nodes if n["uid"] == "switch")
    switch["node_interfaces"].append(_mesh_interface("sw-4", "02:00:00:00:05:04", [cable]))
    mesh = parse_mesh(json.dumps({"nodes": nodes}))
    uplink = mesh.uplink_of(mesh.node_by_mac("02:00:00:00:04:00"))
    assert (uplink.ap_mac, uplink.link_type) == ("02:00:00:00:01:00", "WLAN")


def test_an_entry_with_one_cable_is_no_switch():
    """Nothing is led through it, and a device beside it stays without an access point."""
    nodes = _behind_a_switch()
    switch = next(n for n in nodes if n["uid"] == "switch")
    switch["node_interfaces"] = switch["node_interfaces"][1:2]
    nodes[0]["node_interfaces"] = nodes[0]["node_interfaces"][:1]
    nodes = [n for n in nodes if n["uid"] != "rep"]
    mesh = parse_mesh(json.dumps({"nodes": nodes}))
    assert "02:00:00:00:06:00" not in mesh.links
