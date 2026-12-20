"""The web-interface paths of the client and the connection check, without a box."""

import asyncio
import json
from unittest.mock import MagicMock, patch

import pytest
import requests
from requests.auth import HTTPDigestAuth

from custom_components.fritz_box_settings import connection_check
from custom_components.fritz_box_settings.api import FritzNetworkClient


def _client(tls: bool = False) -> FritzNetworkClient:
    client = FritzNetworkClient("192.168.178.1", None, "user", "secret", use_tls=tls)
    client._fc = MagicMock()
    return client


def test_web_data_renews_the_session_once_and_then_gives_up():
    client = _client()
    client._web_sid = "old"
    calls = []

    def post(path, data):
        calls.append(data["sid"])
        raise requests.ConnectionError("gone")

    client._web_post = post
    client._web_login = lambda: "new"

    with pytest.raises(requests.ConnectionError):
        client._web_data(page="x")

    assert calls == ["old", "new"]
    assert client._web_sid is None


def test_web_data_parses_the_answer():
    client = _client()
    client._web_sid = "sid"
    client._web_post = lambda path, data: json.dumps({"pid": "x"})

    assert client._web_data(page="x") == {"pid": "x"}


@pytest.mark.parametrize("tls", [False, True])
def test_the_stream_connection_follows_the_tls_setting(tls):
    connection = _client(tls)._new_connection()

    assert type(connection).__name__ == ("HTTPSConnection" if tls else "HTTPConnection")


def test_capture_interfaces_are_read_from_the_capture_page():
    client = _client()
    client._web_sid = "sid"
    connection = MagicMock()
    connection.getresponse.return_value.status = 200
    connection.getresponse.return_value.read.return_value = b"<html></html>"
    client._new_connection = lambda: connection

    with patch(
        "custom_components.fritz_box_settings.api.parse_capture_interfaces",
        return_value=[{"a": "b"}],
    ):
        assert client.get_capture_interfaces() == [{"a": "b"}]
    connection.close.assert_called_once()


def test_capture_interfaces_fail_on_a_refusal():
    client = _client()
    client._web_sid = "sid"
    connection = MagicMock()
    connection.getresponse.return_value.status = 403
    client._new_connection = lambda: connection
    client._web_login = MagicMock(return_value="new")

    with pytest.raises(ValueError):
        client.get_capture_interfaces()
    client._web_login.assert_called_once()
    assert connection.close.call_count == 2


@pytest.mark.parametrize("status", [200, 403])
def test_a_dropped_session_is_renewed_for_the_capture_interfaces(status):
    client = _client()
    client._web_sid = "old"
    client._web_login = MagicMock(return_value="new")
    connection = MagicMock()
    stale, fresh = MagicMock(status=status), MagicMock(status=200)
    connection.getresponse.side_effect = [stale, fresh]
    client._new_connection = lambda: connection

    with patch(
        "custom_components.fritz_box_settings.api.parse_capture_interfaces",
        side_effect=[[], [{"a": "b"}]] if status == 200 else [[{"a": "b"}]],
    ):
        assert client.get_capture_interfaces() == [{"a": "b"}]
    assert "sid=new" in connection.request.call_args.args[1]


def test_a_failed_download_does_not_name_the_session():
    client = _client()
    client._fc.session.get.side_effect = requests.ConnectionError(
        "no answer for /devicehostlist.lua?sid=0123456789abcdef"
    )

    with pytest.raises(requests.ConnectionError) as err:
        client._download("/devicehostlist.lua?sid=0123456789abcdef")

    assert "0123456789abcdef" not in str(err.value)


def test_stopping_captures_asks_the_box_and_swallows_errors():
    client = _client()
    connection = MagicMock()
    client._new_connection = lambda: connection

    client.stop_captures("sid")
    assert "stopall" in connection.request.call_args.args[1]

    connection.request.side_effect = OSError("down")
    client.stop_captures("sid")

    client._web_sid = None
    client._web_login = MagicMock(side_effect=PermissionError("no"))
    client.stop_captures()


def _reservation_list(*rows: tuple[str, str]) -> str:
    return json.dumps({"network": [{"mac": mac, "static_dhcp": value} for mac, value in rows]})


def test_the_fixed_addresses_of_all_devices_are_read_in_one_request():
    client = _client()
    client._web_sid = "sid"
    client._web_get = MagicMock(
        return_value=_reservation_list(("AA:BB:CC:DD:EE:01", "1"), ("AA:BB:CC:DD:EE:02", "0"))
    )
    client._read_edit_form = MagicMock()

    result = client.get_ip_reservations(["aa:bb:cc:dd:ee:01", "aa:bb:cc:dd:ee:02"])
    client.get_ip_reservations(["aa:bb:cc:dd:ee:02"])

    assert result == {"aa:bb:cc:dd:ee:01": {"fixed": True}, "aa:bb:cc:dd:ee:02": {"fixed": False}}
    assert client._web_get.call_count == 1
    assert "static_dhcp" in client._web_get.call_args.args[0]
    client._read_edit_form.assert_not_called()


def test_devices_without_a_clear_row_are_read_one_by_one_up_to_the_limit():
    client = _client()
    client._web_sid = "sid"
    client._web_get = MagicMock(
        return_value=_reservation_list(
            ("AA:BB:CC:DD:EE:01", "1"),
            ("AA:BB:CC:DD:EE:02", "0"),
            ("AA:BB:CC:DD:EE:02", "1"),
            ("AA:BB:CC:DD:EE:03", ""),
        )
    )
    client._read_edit_form = MagicMock(return_value={"fixed": False, "editable": True})
    macs = [f"aa:bb:cc:dd:ee:0{n}" for n in (1, 2, 3, 4)]

    result = client.get_ip_reservations(macs, max_age=0, limit=2)

    assert list(result) == macs[:3]
    assert [c.args[0] for c in client._read_edit_form.call_args_list] == macs[1:3]


def test_a_dropped_session_is_renewed_for_the_list_of_fixed_addresses():
    client = _client()
    client._web_sid = "old"
    client._web_login = MagicMock(return_value="new")
    client._web_get = MagicMock(
        side_effect=["<!DOCTYPE html>", _reservation_list(("AA:BB:CC:DD:EE:01", "1"))]
    )

    assert client.get_ip_reservation("aa:bb:cc:dd:ee:01") == {"fixed": True}
    assert "sid=new" in client._web_get.call_args.args[0]


def test_a_box_without_the_list_is_not_asked_for_it_again_at_once():
    client = _client()
    client._web_login = MagicMock(return_value="sid")
    client._web_get = MagicMock(return_value="{}")
    client._read_edit_form = MagicMock(return_value=None)

    client.get_ip_reservations(["m1"], max_age=0)
    client.get_ip_reservations(["m1"], max_age=0)

    assert client._web_get.call_count == 2
    assert client._read_edit_form.call_count == 2


def test_the_fixed_address_is_read_through_the_device_list():
    client = _client()
    client._read_reservation_list = lambda max_age: {}
    pages = [
        {"data": {"active": [{"mac": "AA:BB:CC:DD:EE:01", "UID": "landevice1"}], "passive": []}},
        {"data": {"vars": {"dev": {"ipv4": {"dhcp": {"alwaysSameIp": True}}}}}},
    ]
    client._web_data = lambda **fields: pages.pop(0)

    result = client.get_ip_reservation("aa:bb:cc:dd:ee:01")

    assert result and result["fixed"] is True
    pages.append({"data": {"active": [], "passive": []}})
    assert client.get_ip_reservation("aa:bb:cc:dd:ee:99") is None


def test_the_fixed_address_is_none_when_the_box_fails():
    client = _client()
    client._web_get = MagicMock(side_effect=requests.ConnectionError("x"))
    client._web_data = MagicMock(side_effect=requests.ConnectionError("x"))

    assert client.get_ip_reservation("AA:BB:CC:DD:EE:01") is None


def test_edit_forms_are_kept_for_a_while():
    client = _client()
    client._read_reservation_list = lambda max_age: {}
    client._read_edit_form = MagicMock(return_value={"fixed": False})

    client.get_ip_reservations(["m1"])
    client.get_ip_reservations(["m1"])

    assert client._read_edit_form.call_count == 1


def test_the_vpn_page_without_the_wanted_shape_is_none():
    client = _client()
    client._web_data = lambda **f: {"pid": "shareWireguard", "data": {}}
    assert client.get_vpn() is None
    client._web_data = lambda **f: {"pid": "other"}
    assert client.get_vpn() is None
    client._web_data = lambda **f: {
        "pid": "shareWireguard",
        "data": {"init": {"boxConnections": {"c": 1}}, "key": "secret"},
    }
    assert client.get_vpn() == {"data": {"init": {"boxConnections": {"c": 1}}}}


def test_reboot_and_reconnect_call_the_box():
    client = _client()
    client._fc.services = {"WANIPConn1": None}
    client.reboot()
    client.reconnect()
    names = [c.args[1] for c in client._fc.call_action.call_args_list]
    assert names == ["Reboot", "ForceTermination"]


def test_box_port_prefers_the_entry_then_the_tls_default():
    assert connection_check.box_port({"port": 1234}) == 1234
    assert connection_check.box_port({"use_tls": True}) == 49443
    assert connection_check.box_port({}) == 49000


async def test_timed_reports_a_timeout_and_an_oserror(monkeypatch):
    monkeypatch.setattr(connection_check, "TIMEOUT", 0.01)

    async def slow():
        await asyncio.sleep(1)

    async def broken():
        raise OSError(111, "Connection refused")

    assert await connection_check._timed(slow()) == (False, None, "timeout")
    assert await connection_check._timed(broken()) == (False, None, "Connection refused")


async def test_the_verdict_names_dns_and_web(monkeypatch):
    async def ok(host, port):
        return None

    async def bad(name):
        raise OSError(1, "no name")

    monkeypatch.setattr(connection_check, "_connect", ok)
    monkeypatch.setattr(connection_check, "_resolve", bad)
    assert (await connection_check.run_checks("box", 1))["verdict"] == "dns"

    async def web_fails(host, port):
        if host == connection_check.TEST_NAME:
            raise OSError(1, "no")

    monkeypatch.setattr(connection_check, "_connect", web_fails)
    monkeypatch.setattr(connection_check, "_resolve", lambda n: ok(n, 0))
    assert (await connection_check.run_checks("box", 1))["verdict"] == "web"

    async def box_fails(host, port):
        if host == "box":
            raise OSError(1, "no")

    monkeypatch.setattr(connection_check, "_connect", box_fails)
    assert (await connection_check.run_checks("box", 1))["verdict"] == "box"


def _cpu_client(answers):
    client = _client()
    client._web_sid = "sid1"
    client._web_login = MagicMock(return_value="sid2")
    client._web_get = MagicMock(side_effect=answers)
    return client


def test_the_cpu_temperature_is_the_newest_value():
    client = _cpu_client(['{"CPUTEMP": "72,72,71"}'])
    assert client.get_cpu_temperature() == 72
    assert "CPUTEMP=cpu:status/StatTemperature" in client._web_get.call_args.args[0]


def test_a_box_without_the_sensor_says_none_after_one_new_session():
    # no value, an empty list and 0 are all "no sensor"; a missing value may be a dropped session
    assert _cpu_client(['{"CPUTEMP": ""}']).get_cpu_temperature() is None
    assert _cpu_client(['{"CPUTEMP": "0,0"}']).get_cpu_temperature() is None
    client = _cpu_client(['{"other": 1}', '{"other": 1}'])
    assert client.get_cpu_temperature() is None
    client._web_login.assert_called_once()


def test_a_dropped_session_is_renewed_once_for_the_temperature():
    client = _cpu_client(['{"other": 1}', '{"CPUTEMP": "65,65"}'])
    assert client.get_cpu_temperature() == 65
    client._web_login.assert_called_once()
    assert "sid=sid2" in client._web_get.call_args.args[0]


def test_an_answer_that_is_no_json_is_an_error_after_the_second_try():
    client = _cpu_client(["<html>", "<html>"])
    with pytest.raises(ValueError):
        client.get_cpu_temperature()


def test_cpu_load_and_ram_are_read_from_the_newest_value_of_the_energy_monitor_page():
    from custom_components.fritz_box_settings.api import parse_utilization

    page = {
        "data": {
            "cpuutil": {"series": [["17", "20", "24"], ["0", "0", "0"]]},
            "ramusage": {"series": [[28, 28], [35, 35], [37, 38]]},
        }
    }
    assert parse_utilization(page) == {"cpu": 24, "ram": 38}
    # one of the two missing or out of range: the other one stays
    assert parse_utilization({"data": {"cpuutil": page["data"]["cpuutil"]}}) == {"cpu": 24}
    assert parse_utilization({"data": {"ramusage": {"series": [[250]]}}}) is None
    assert parse_utilization({"data": {}}) is None
    assert parse_utilization([]) is None


MAC = "02:00:00:00:00:09"


def _listing(*entries):
    response = MagicMock(status_code=200)
    response.json.return_value = {"landevice": list(entries)}
    return response


def _entry(**data):
    return {"UID": "landevice7", "mac": MAC.upper(), "active": "0", **data}


def _box(*answers):
    client = _client()
    client._web_sid = "sid"
    client._web_login = MagicMock(return_value="new")
    client._fc.session.request.side_effect = list(answers)
    return client


def _methods(client):
    return [c.args[0] for c in client._fc.session.request.call_args_list]


def test_a_device_is_deleted_in_the_box_and_read_back():
    client = _box(_listing(_entry()), MagicMock(status_code=200), _listing())

    assert client.delete_box_device(MAC) == "deleted"

    assert _methods(client) == ["GET", "DELETE", "GET"]
    delete = client._fc.session.request.call_args_list[1]
    assert delete.args[1].endswith("/api/v0/generic/landevice/landevice/landevice7")
    assert delete.kwargs["headers"]["Authorization"] == "AVM-SID sid"


def test_a_device_the_box_keeps_counts_as_refused():
    client = _box(_listing(_entry()), MagicMock(status_code=200), _listing(_entry()))

    assert client.delete_box_device(MAC) == "refused"


@pytest.mark.parametrize(
    ("entries", "state"),
    [
        ([], "missing"),
        ([_entry(active="1")], "online"),
        ([_entry(modification_flags="x,device_not_deleteable")], "locked"),
        ([_entry(UID="../other")], "locked"),
        ([_entry(mac="02:00:00:00:00:08")], "missing"),
    ],
)
def test_nothing_is_deleted_that_must_not_be(entries, state):
    client = _box(_listing(*entries))

    assert client.delete_box_device(MAC) == state

    assert _methods(client) == ["GET"]


def test_a_dropped_session_is_renewed_for_the_device_list():
    client = _box(MagicMock(status_code=403), _listing(_entry()))

    assert client.get_box_device_state(MAC) == "ok"
    client._web_login.assert_called_once()


def _session_after_tr064():
    """A real session as fritzconnection leaves it: digest auth that already holds a nonce."""
    session = requests.Session()
    session.auth = HTTPDigestAuth("user", "secret")
    session.auth.init_per_thread_state()
    session.auth._thread_local.last_nonce = "n"  # noqa: SLF001
    session.auth._thread_local.chal = {"realm": "r", "nonce": "n", "qop": "auth"}  # noqa: SLF001
    return session


@pytest.mark.parametrize(
    "call",
    [lambda c: c.get_box_device_state(MAC), lambda c: c.set_vpn("vpn1", True)],
)
def test_the_digest_login_of_tr064_does_not_replace_the_web_session(call):
    client = _client()
    client._web_sid = "sid"
    session = _session_after_tr064()
    sent = []

    def send(request, **kwargs):
        sent.append(request.headers["Authorization"])
        response = requests.Response()
        response.status_code = 200
        response._content = b'{"landevice": []}'  # noqa: SLF001
        return response

    session.send = send
    client._fc.session = session

    call(client)

    assert sent == ["AVM-SID sid"]


def _fixable(**data):
    return _entry(
        **{
            "ip": "192.0.2.10",
            "static_dhcp": "0",
            "ipv6_ifid": "::1",
            "allow_pcp_and_upnp": "1",
            **data,
        }
    )


def test_a_fixed_address_is_written_with_the_other_fields_kept_and_read_back():
    stored = _fixable(ip="192.0.2.20", static_dhcp="1")
    client = _box(_listing(_fixable()), MagicMock(status_code=200), _listing(stored))
    client._reservation_list = (0.0, {MAC: False})

    assert client.set_box_reservation(MAC, "192.0.2.10", "192.0.2.20", True) == "saved"

    assert _methods(client) == ["GET", "PUT", "GET"]
    put = client._fc.session.request.call_args_list[1]
    assert put.args[1].endswith("/api/v0/generic/landevice/landevice/landevice7")
    assert put.kwargs["json"] == {
        "static_dhcp": "1",
        "ipv6_ifid": "::1",
        "allow_pcp_and_upnp": "1",
        "ip": "192.0.2.20",
    }
    assert client._reservation_list is None


def test_an_address_the_box_does_not_take_counts_as_refused():
    client = _box(_listing(_fixable()), MagicMock(status_code=200), _listing(_fixable()))

    assert client.set_box_reservation(MAC, "192.0.2.10", "192.0.2.10", True) == "refused"


def test_a_write_that_cannot_be_read_back_is_unverified():
    client = _box(_listing(_fixable()), MagicMock(status_code=200), requests.ConnectionError("x"))

    assert client.set_box_reservation(MAC, "192.0.2.10", "192.0.2.10", True) == "unverified"


@pytest.mark.parametrize(
    ("entries", "result"),
    [
        ([], "missing"),
        ([_fixable(), _fixable(UID="landevice8")], "ambiguous"),
        ([_fixable(UID="../other")], "locked"),
        ([_entry(ip="192.0.2.10")], "unsupported"),
        ([_fixable(ip="192.0.2.11")], "changed"),
        ([_fixable(), _fixable(mac="02:00:00:00:00:08", ip="192.0.2.20")], "taken"),
    ],
)
def test_no_address_is_written_that_must_not_be(entries, result):
    client = _box(_listing(*entries))

    assert client.set_box_reservation(MAC, "192.0.2.10", "192.0.2.20", True) == result

    assert _methods(client) == ["GET"]


@pytest.mark.parametrize(
    ("other_fixed", "fixed", "result"),
    [("1", True, "taken"), ("0", True, "saved"), ("1", False, "saved")],
)
def test_the_present_address_is_not_fixed_twice(other_fixed, fixed, result):
    other = _fixable(UID="landevice8", mac="02:00:00:00:00:08", static_dhcp=other_fixed)
    stored = _fixable(static_dhcp="1" if fixed else "0")
    client = _box(_listing(_fixable(), other), MagicMock(status_code=200), _listing(stored, other))

    assert client.set_box_reservation(MAC, "192.0.2.10", "192.0.2.10", fixed) == result
