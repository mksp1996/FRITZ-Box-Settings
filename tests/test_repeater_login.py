"""A repeater with a password of its own: stored login, rare retries, repair and its form."""

from datetime import timedelta
from unittest.mock import patch

from fritzconnection.core.exceptions import FritzAuthorizationError, FritzConnectionException
from homeassistant.components.repairs import repairs_flow_manager
from homeassistant.helpers import issue_registry as ir
from homeassistant.setup import async_setup_component
import pytest

from custom_components.fritz_box_settings.capture import KEY_CAPTURES
from custom_components.fritz_box_settings.const import DOMAIN
from custom_components.fritz_box_settings.diagnostics import async_get_config_entry_diagnostics
from custom_components.fritz_box_settings.repairs import RepeaterLoginFlow, async_create_fix_flow
from custom_components.fritz_box_settings.repeater import repeater_issue_id, try_repeater_login

from .conftest import REPEATER
from .test_repeater import FakeRepeater, _setup, _with_repeater

BOX = {"username": "user", "password": "secret"}


class OwnPassword(FakeRepeater):
    """A repeater that takes only the logins in ``accepts``; None as user means any."""

    accepts: tuple[str | None, str] = (None, "own")
    listed: str | None = None
    tried: list[tuple[str | None, str]] = []

    def login_page(self):
        return self.listed, 0

    @property
    def tr064_user(self):
        return "chosen"

    def read_uptime(self):
        user, password = self.args[2], self.args[3]
        OwnPassword.tried.append((user, password))
        wanted_user, wanted = OwnPassword.accepts
        if password != wanted or (wanted_user is not None and user != wanted_user):
            raise FritzAuthorizationError("401")
        return self.uptime


@pytest.fixture
def repeater_client():
    FakeRepeater.instances.clear()
    OwnPassword.accepts, OwnPassword.listed, OwnPassword.tried = (None, "own"), None, []
    with patch("custom_components.fritz_box_settings.repeater.FritzNetworkClient", OwnPassword):
        yield OwnPassword


def _issue(hass, entry):
    return ir.async_get(hass).async_get_issue(DOMAIN, repeater_issue_id(entry.entry_id, REPEATER))


async def _refused_twice(hass, fake_client, entry):
    _with_repeater(fake_client)
    await _setup(hass, entry)
    repeater = entry.runtime_data.repeaters[REPEATER]
    await repeater.async_refresh()
    await hass.async_block_till_done()
    return repeater


async def _fix(hass, entry, user_input):
    flow = await async_create_fix_flow(
        hass, repeater_issue_id(entry.entry_id, REPEATER), _issue(hass, entry).data
    )
    assert isinstance(flow, RepeaterLoginFlow)
    flow.hass = hass
    assert (await flow.async_step_init())["type"].value == "form"
    result = await flow.async_step_init(user_input)
    await hass.async_block_till_done(wait_background_tasks=True)
    return result


async def test_two_refusals_raise_a_repair_and_slow_the_polls(
    hass, fake_client, repeater_client, entry
):
    _with_repeater(fake_client)
    await _setup(hass, entry)
    repeater = entry.runtime_data.repeaters[REPEATER]
    assert not repeater.login_refused and _issue(hass, entry) is None

    await repeater.async_refresh()

    assert repeater.login_refused
    assert repeater.update_interval == timedelta(hours=6)
    issue = _issue(hass, entry)
    assert issue.is_fixable and issue.data["mac"] == REPEATER

    # it takes the login after all: back to the usual pace, the repair goes
    OwnPassword.accepts = (None, "secret")
    await repeater.async_refresh()
    assert not repeater.login_refused
    assert repeater.update_interval == timedelta(seconds=300)
    assert _issue(hass, entry) is None


async def test_another_failure_ends_the_row_but_keeps_the_repair(
    hass, fake_client, repeater_client, entry
):
    repeater = await _refused_twice(hass, fake_client, entry)

    with patch.object(OwnPassword, "connect", side_effect=FritzConnectionException("down")):
        await repeater.async_refresh()

    assert not repeater.login_refused
    assert repeater.update_interval == timedelta(seconds=300)
    assert _issue(hass, entry) is not None


async def test_the_repair_stores_the_password_and_the_repeater_answers(
    hass, fake_client, repeater_client, entry
):
    await _refused_twice(hass, fake_client, entry)

    result = await _fix(hass, entry, {"password": "own"})

    assert result["type"].value == "create_entry"
    assert entry.data["repeater_logins"] == {REPEATER: {"username": "user", "password": "own"}}
    assert entry.data["password"] == "secret"  # the box keeps its own
    repeater = entry.runtime_data.repeaters[REPEATER]
    assert repeater.last_update_success and repeater.client.args[2:4] == ("user", "own")
    assert _issue(hass, entry) is None


async def test_a_wrong_password_stays_in_the_form_and_stores_nothing(
    hass, fake_client, repeater_client, entry
):
    await _refused_twice(hass, fake_client, entry)

    result = await _fix(hass, entry, {"password": "wrong", "username": "anna"})

    assert result["type"].value == "form"
    assert result["errors"] == {"base": "invalid_auth"}
    assert "repeater_logins" not in entry.data


async def test_a_repeater_that_does_not_answer_the_test_says_so(
    hass, fake_client, repeater_client, entry
):
    await _refused_twice(hass, fake_client, entry)

    with patch.object(OwnPassword, "connect", side_effect=FritzConnectionException("down")):
        result = await _fix(hass, entry, {"password": "own"})

    assert result["errors"] == {"base": "cannot_connect"}
    assert "repeater_logins" not in entry.data


@pytest.mark.parametrize(
    ("accepts", "listed", "given", "used", "tries"),
    [
        (None, None, "", "user", ["user"]),
        ("anna", "anna", "", "anna", ["anna"]),
        ("user", "anna", "", "user", ["anna", "user"]),
        ("chosen", None, "", "chosen", ["user", None]),
        ("berta", "anna", "berta", "berta", ["berta"]),
    ],
)
def test_the_users_a_login_is_tried_with(repeater_client, accepts, listed, given, used, tries):
    OwnPassword.accepts, OwnPassword.listed = (accepts, "own"), listed
    if accepts == "chosen":  # only fritzconnection's own choice is taken
        OwnPassword.accepts = (None, "own")

        def refuse_named(self):
            OwnPassword.tried.append((self.args[2], self.args[3]))
            if self.args[2] is not None:
                raise FritzAuthorizationError("401")
            return 1

        with patch.object(OwnPassword, "read_uptime", refuse_named):
            assert try_repeater_login(BOX, "192.0.2.77", given, "own") == used
    else:
        assert try_repeater_login(BOX, "192.0.2.77", given, "own") == used
    assert [user for user, _ in OwnPassword.tried] == tries
    assert {password for _, password in OwnPassword.tried} == {"own"}  # never the box's


def test_a_given_user_is_the_only_one_tried(repeater_client):
    OwnPassword.accepts = ("anna", "own")
    with pytest.raises(FritzAuthorizationError):
        try_repeater_login(BOX, "192.0.2.77", "berta", "own")
    assert [user for user, _ in OwnPassword.tried] == ["berta"]


async def test_the_login_of_a_repeater_is_not_in_the_diagnostics(
    hass, fake_client, repeater_client, entry
):
    await _refused_twice(hass, fake_client, entry)
    await _fix(hass, entry, {"password": "own", "username": "anna"})

    diagnostics = await async_get_config_entry_diagnostics(hass, entry)

    text = str(diagnostics)
    assert "anna" not in text and "'own'" not in text
    assert diagnostics["entry"]["repeater_logins"] == "**REDACTED**"


async def test_a_repeater_no_longer_chosen_loses_its_login_and_repair(
    hass, fake_client, repeater_client, entry
):
    await _refused_twice(hass, fake_client, entry)
    hass.config_entries.async_update_entry(
        entry,
        data={**entry.data, "repeater_logins": {REPEATER: {"username": "a", "password": "b"}}},
    )

    hass.config_entries.async_update_entry(entry, options={"repeaters": []})
    await hass.async_block_till_done(wait_background_tasks=True)

    assert entry.data["repeater_logins"] == {}
    assert _issue(hass, entry) is None


async def test_the_panel_and_the_problem_sensor_name_the_refusal(
    hass, hass_ws_client, fake_client, repeater_client, entry
):
    repeater = await _refused_twice(hass, fake_client, entry)
    manager = hass.data[KEY_CAPTURES][entry.entry_id].repeaters[REPEATER]
    assert repeater.login_refused
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": f"{DOMAIN}/capture/status", "entry_id": entry.entry_id})
    [source] = (await client.receive_json())["result"]["repeaters"]
    assert source["login_refused"] is True

    manager.set_problem("start_failed", "the repeater is not connected")
    assert manager.ring_problem == ("login_refused", None)


async def test_the_repair_works_as_home_assistant_starts_it(
    hass, fake_client, repeater_client, entry
):
    assert await async_setup_component(hass, "repairs", {})
    await _refused_twice(hass, fake_client, entry)
    manager = repairs_flow_manager(hass)

    form = await manager.async_init(
        DOMAIN, data={"issue_id": repeater_issue_id(entry.entry_id, REPEATER)}
    )
    assert form["type"].value == "form" and not form["errors"]

    result = await manager.async_configure(form["flow_id"], {"password": "own"})
    await hass.async_block_till_done(wait_background_tasks=True)
    assert result["type"].value == "create_entry"
    assert entry.data["repeater_logins"][REPEATER]["password"] == "own"
    assert _issue(hass, entry) is None


async def _options(hass, entry, **user_input):
    result = await hass.config_entries.options.async_init(entry.entry_id)
    return await hass.config_entries.options.async_configure(result["flow_id"], user_input)


async def _finish(hass, result, **user_input):
    result = await hass.config_entries.options.async_configure(result["flow_id"], user_input)
    await hass.async_block_till_done(wait_background_tasks=True)
    return result


async def test_choosing_a_repeater_with_another_password_asks_for_it(
    hass, fake_client, repeater_client, entry
):
    _with_repeater(fake_client)
    await _setup(hass, entry, chosen=())

    step = await _options(hass, entry, repeaters=[REPEATER])
    assert step["step_id"] == "repeater_login"

    wrong = await _finish(hass, step, password="wrong")
    assert wrong["errors"] == {"base": "invalid_auth"}
    empty = await _finish(hass, wrong)
    assert empty["errors"] == {"base": "password_missing"}
    result = await _finish(hass, empty, password="own")

    assert result["type"].value == "create_entry"
    assert entry.options["repeaters"] == [REPEATER]
    assert "repeater_login_edit" not in entry.options and "password" not in entry.options
    assert entry.data["repeater_logins"] == {REPEATER: {"username": "user", "password": "own"}}
    repeater = entry.runtime_data.repeaters[REPEATER]
    assert repeater.last_update_success and repeater.client.args[3] == "own"
    assert _issue(hass, entry) is None


async def test_the_login_of_a_new_repeater_can_be_left_for_later(
    hass, fake_client, repeater_client, entry
):
    _with_repeater(fake_client)
    await _setup(hass, entry, chosen=())

    result = await _finish(hass, await _options(hass, entry, repeaters=[REPEATER]), login_skip=True)

    assert result["type"].value == "create_entry"
    assert entry.options["repeaters"] == [REPEATER] and "repeater_logins" not in entry.data


async def test_a_repeater_that_takes_the_box_login_or_does_not_answer_is_not_asked_about(
    hass, fake_client, repeater_client, entry
):
    _with_repeater(fake_client)
    await _setup(hass, entry, chosen=())
    OwnPassword.accepts = (None, "secret")
    result = await _options(hass, entry, repeaters=[REPEATER])
    assert result["type"].value == "create_entry"
    await hass.async_block_till_done(wait_background_tasks=True)

    hass.config_entries.async_update_entry(entry, options={"repeaters": []})
    await hass.async_block_till_done(wait_background_tasks=True)
    with patch.object(OwnPassword, "connect", side_effect=FritzConnectionException("down")):
        result = await _options(hass, entry, repeaters=[REPEATER])
        # the reload and its first poll end while the stand-in is in place: left running, they
        # would reach for the network after the test
        await hass.async_block_till_done(wait_background_tasks=True)
    assert result["type"].value == "create_entry"


async def test_the_login_of_a_chosen_repeater_is_changed_and_removed_in_the_options(
    hass, fake_client, repeater_client, entry
):
    await _refused_twice(hass, fake_client, entry)

    step = await _options(hass, entry, repeaters=[REPEATER], repeater_login_edit=REPEATER)
    assert step["step_id"] == "repeater_edit"
    assert "login_remove" not in [str(k) for k in step["data_schema"].schema]
    await _finish(hass, step, password="own", username="anna")
    # only the login changed: the entry is loaded again all the same
    assert entry.runtime_data.repeaters[REPEATER].client.args[2:4] == ("anna", "own")

    step = await _options(hass, entry, repeaters=[REPEATER], repeater_login_edit=REPEATER)
    await _finish(hass, step, login_remove=True)
    assert entry.data["repeater_logins"] == {}
    assert entry.runtime_data.repeaters[REPEATER].refusals == 1
