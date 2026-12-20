"""Constants for the FRITZ!Box network integration."""

from __future__ import annotations

DOMAIN = "fritz_box_settings"

CONF_USE_TLS = "use_tls"
CONF_ENABLE_GPON = "enable_gpon"
CONF_VERIFY_TLS = "verify_tls"

CONF_SCAN_INTERVAL = "scan_interval"
CONF_REPEATERS = "repeaters"
# in the data of the entry, not in the options: {mac: {username, password}} of repeaters that do
# not take the login of the box
CONF_REPEATER_LOGINS = "repeater_logins"
# fields of the options flow only, never stored
CONF_REPEATER_EDIT = "repeater_login_edit"
CONF_LOGIN_SKIP = "login_skip"
CONF_LOGIN_REMOVE = "login_remove"
CONF_SWITCH_AREAS = "switch_areas"
CONF_CONSIDER_HOME = "consider_home"
CONF_DEVICE_TRACKING = "device_tracking"
CONF_FILTER_MODE = "filter_mode"
CONF_FILTER_DEVICES = "filter_devices"
CONF_IGNORE_GUESTS = "ignore_guests"
CONF_IGNORE_PRIVATE_MACS = "ignore_private_macs"
CONF_ADOPT_NAMES = "adopt_names"
CONF_HIDDEN_MACS = "hidden_macs"
CONF_SKIP_OFFLINE = "skip_offline"
CONF_SHOW_VENDOR = "show_vendor"
CONF_WAKE_ON_LAN_WIFI = "wake_on_lan_wifi"
CONF_STALE_REPAIR = "stale_repair"
CONF_STALE_DAYS = "stale_days"
CONF_NOISE_WARN_DB = "noise_warn_db"
CONF_RING_AUTOSTART = "ring_autostart"
CONF_RING_INTERFACE = "ring_interface"
# a packet filter in the syntax of tcpdump, which the box applies to the ring buffer
CONF_RING_FILTER = "ring_filter"
CONF_RING_MINUTES = "ring_minutes"
CONF_RING_MB = "ring_mb"
CONF_RING_TRIGGER = "ring_trigger"
CONF_RING_TRIGGER_STATE = "ring_trigger_state"
CONF_RING_AFTER = "ring_after"
# keep what the ring buffers hold when the integration is reloaded or Home Assistant stops
CONF_RING_SAVE_ON_END = "ring_save_on_end"
# the ring buffer of one repeater; minutes, trigger and wait are those above
CONF_RING_REPEATER = "ring_repeater"
CONF_RING_REPEATER_AUTOSTART = "ring_repeater_autostart"
CONF_RING_REPEATER_INTERFACE = "ring_repeater_interface"
CONF_RING_REPEATER_FILTER = "ring_repeater_filter"
CONF_RING_REPEATER_MB = "ring_repeater_mb"
DEFAULT_RING_REPEATER_INTERFACE = "1-ath0"

FILTER_ALL = "all"
FILTER_INCLUDE = "include"
FILTER_EXCLUDE = "exclude"

# the areas that get switches (and the Wake on LAN button); an entry of an earlier version has all
AREA_CLIENTS = "clients"
AREA_PORTS = "ports"
AREA_VPN = "vpn"
AREA_ROUTES = "routes"
AREA_WIFI = "wifi"
SWITCH_AREAS = [AREA_CLIENTS, AREA_WIFI, AREA_PORTS, AREA_VPN, AREA_ROUTES]
DEFAULT_SCAN_INTERVAL = 30
DEFAULT_CONSIDER_HOME = 30
DEFAULT_DEVICE_TRACKING = True
DEFAULT_IGNORE_GUESTS = False
DEFAULT_IGNORE_PRIVATE_MACS = False
DEFAULT_ADOPT_NAMES = True
DEFAULT_SKIP_OFFLINE = False
DEFAULT_SHOW_VENDOR = False
DEFAULT_WAKE_ON_LAN_WIFI = False
DEFAULT_STALE_REPAIR = False
DEFAULT_STALE_DAYS = 30
DEFAULT_RING_INTERFACE = "1-lan"
DEFAULT_RING_MINUTES = 5
DEFAULT_RING_MB = 100
DEFAULT_RING_AFTER = 30
# 0 turns the weak-line repair off
DEFAULT_NOISE_WARN_DB = 10

# After repeated failures the poll interval doubles, never beyond this.
MAX_BACKOFF_SECONDS = 300
# After a failed read the mesh read last stays for this many polls, then only its nodes.
MESH_KEEP_POLLS = 10
# The box takes a while to show a changed internet access in its host list;
# until then the switch shows what was just asked for.
WAN_OVERRIDE_SECONDS = 120
# The access profiles of the box rarely change: read them every n-th poll.
FILTER_PROFILE_REFRESH_POLLS = 20
# A new firmware is not urgent to the minute: ask for it every n-th poll (about an hour).
FIRMWARE_REFRESH_POLLS = 120
# the fixed-address state comes from the web interface, for all devices in one request; a device
# that answer leaves open takes a request of its own, a few of them per poll. Each is read again
# after this many seconds
RESERVATION_PER_POLL = 3
RESERVATION_REFRESH_SECONDS = 3600
# how long the one request for all devices rests after the box did not answer it
RESERVATION_BULK_RETRY_SECONDS = 600
BACKOFF_AFTER_FAILURES = 3
# The addresses, link rates and DSL line change rarely: read them every n-th poll, and at once
# after the box reconnected.
INTERNET_DETAIL_POLLS = 10
# How many throughput samples and events of the internet connection are kept in memory.
INTERNET_HISTORY = 240

# the history of the devices: a day in steps of five minutes, a week in hours
HISTORY_FINE_SECONDS = 300
HISTORY_OFFLINE_SECONDS = 1800
HISTORY_COARSE_SECONDS = 3600
HISTORY_DAYS = 7
# the data volume per day is kept for this many days
TRAFFIC_DAYS = 366
# the days of traffic the list of devices comes with; the year is read on request
TRAFFIC_SUMMARY_DAYS = 35
HISTORY_SAVE_DELAY = 300
# sessions kept per WireGuard connection
VPN_SESSIONS_KEPT = 500
INTERNET_EVENTS = 20
# what the history keeps of the connection: events, and the addresses per kind
INTERNET_EVENTS_KEPT = 200
INTERNET_ADDRESSES_KEPT = 20
# What counts as a problem worth a repair: a noise margin below the limit of the options for this
# many seconds, or this many new connections within a day.
INTERNET_LOW_MARGIN_SECONDS = 3600
INTERNET_RECONNECTS_WARN = 5
# a repeater the box does not list for this long is a repair: a restart or an update is shorter
MESH_REPEATER_LOST_SECONDS = 600
# how often a repeater that is controlled from here is asked: it is slow, and little changes
REPEATER_INTERVAL_SECONDS = 300
# a login the repeater refused this often in a row is a repair, and is tried rarely from then on:
# every attempt is an entry in the log of the repeater and can block it for a while
REPEATER_REFUSALS = 2
REPEATER_REFUSED_INTERVAL_SECONDS = 6 * 3600
ISSUE_REPEATER_LOGIN = "repeater_login"

EVENT_DEVICE_RENAMED = f"{DOMAIN}_device_renamed"
EVENT_NEW_DEVICE = f"{DOMAIN}_new_device"
EVENT_DEVICE_ROAMED = f"{DOMAIN}_device_roamed"
EVENT_INTERNET_DISCONNECTED = f"{DOMAIN}_internet_disconnected"
EVENT_INTERNET_RECONNECTED = f"{DOMAIN}_internet_reconnected"
EVENT_INTERNET_IP_CHANGED = f"{DOMAIN}_internet_ip_changed"
# A new access point must show in this many polls in a row before it counts as roaming.
ROAM_CONFIRM_POLLS = 2

# Keys of the entities per client device (also part of the unique id).
KEY_TRACKER = "tracker"
KEY_IP_ADDRESS = "ip_address"
KEY_CONNECTION_TYPE = "connection_type"
KEY_VENDOR = "vendor"
KEY_ACCESS_POINT = "access_point"
KEY_ONLINE_SINCE = "online_since"
KEY_LAST_ONLINE = "last_online"

# Keys of the diagnostic sensors of the box.
# Keys of the device counters of the box.
KEY_DEVICES_ONLINE = "devices_online"
KEY_DEVICES_OFFLINE = "devices_offline"
KEY_DEVICES_TOTAL = "devices_total"

# Keys of the internet connection of the box (device of the box).
KEY_FIRMWARE = "firmware"
KEY_GUEST_WIFI = "guest_wifi"
KEY_WIFI_PREFIX = "wifi_"
KEY_PORT_PREFIX = "port_"
KEY_GUEST_WIFI_QR = "guest_wifi_qr"
KEY_INTERNET_CONNECTED = "internet_connected"
KEY_INTERNET_LINKED = "internet_linked"
KEY_VPN = "vpn"
KEY_VPN_SWITCH = "vpn_switch"
KEY_ROUTE_SWITCH = "route_switch"
KEY_VPN_STATUS = "vpn_status"  # no longer an entity, still the id of the ones to remove
KEY_VPN_SINCE = "vpn_since"
KEY_VPN_UID = "vpn_uid"
# seconds the box needs before a switched VPN connection shows its new state
VPN_VERIFY_SECONDS = 1.5
# polls in a row with no WireGuard list (empty or missing) before the box is believed: right after
# a reboot or a dropped session it often answers with nothing
VPN_EMPTY_POLLS = 3
# the static routes are read every this many polls (5 minutes at the usual 30 seconds): they
# change rarely, and each costs a request. After a switch, an add or a delete they are read at once.
ROUTES_POLLS = 10
# failed reads of the routes in a row after which the entities of the routes turn unavailable
ROUTES_FAILED_READS = 3
# reads in a row that miss a route after which its entity is removed (a route deleted in the box)
ROUTES_GONE_READS = 2
KEY_INTERNET_DOWNLOAD = "internet_download"
KEY_INTERNET_UPLOAD = "internet_upload"
KEY_INTERNET_UPTIME = "internet_uptime"
KEY_INTERNET_BYTES_RECEIVED = "internet_bytes_received"
KEY_INTERNET_BYTES_SENT = "internet_bytes_sent"
KEY_INTERNET_LINE_RATE_DOWN = "internet_line_rate_down"
KEY_INTERNET_LINE_RATE_UP = "internet_line_rate_up"
KEY_INTERNET_LINK_RATE_DOWN = "internet_link_rate_down"
KEY_INTERNET_LINK_RATE_UP = "internet_link_rate_up"
KEY_INTERNET_CONNECTED_SINCE = "internet_connected_since"
KEY_EXTERNAL_IPV4 = "external_ipv4"
KEY_EXTERNAL_IPV6 = "external_ipv6"
KEY_DSL_RATE_DOWN = "dsl_rate_down"
KEY_DSL_RATE_UP = "dsl_rate_up"
KEY_DSL_MAX_RATE_DOWN = "dsl_max_rate_down"
KEY_DSL_MAX_RATE_UP = "dsl_max_rate_up"
KEY_DSL_NOISE_DOWN = "dsl_noise_margin_down"
KEY_DSL_NOISE_UP = "dsl_noise_margin_up"
KEY_DSL_ATTENUATION_DOWN = "dsl_attenuation_down"
KEY_DSL_ATTENUATION_UP = "dsl_attenuation_up"
KEY_DSL_FEC_ERRORS = "dsl_fec_errors"
KEY_DSL_CRC_ERRORS = "dsl_crc_errors"

KEY_BOX_UPTIME = "box_uptime"
KEY_CPU_TEMPERATURE = "cpu_temperature"
KEY_CPU_LOAD = "cpu_load"
KEY_RAM_USAGE = "ram_usage"
KEY_LAST_UPDATE = "last_update"
KEY_FAILED_POLLS = "failed_polls"
KEY_MESH_STATUS = "mesh_status"
KEY_DHCP_POOL = "dhcp_pool"
KEY_MESH_NODES = "mesh_nodes"


def options_reload_signal(entry_id: str) -> str:
    """The signal sent before an entry reloads because its options changed."""
    return f"{DOMAIN}_options_reload_{entry_id}"


def vpn_identifier(serial: str) -> str:
    """The identifier of the device that carries the WireGuard connections of a box."""
    return f"{serial}_vpn"


KEY_ADDRESS_ASSIGNMENT = "address_assignment"
KEY_REFRESH = "refresh"
KEY_RING_BUFFER = "ring_buffer"
KEY_RING_SAVE = "ring_save"
KEY_RING_INTERFACE = "ring_interface"
KEY_RING_MINUTES = "ring_minutes"
KEY_RING_SIZE = "ring_size"
KEY_RING_FILTER = "ring_filter"
KEY_RING_SAVE_ON_END = "ring_save_on_end"
KEY_RING_PROBLEM = "ring_problem"
KEY_RING_RUNNING = "ring_running"
KEY_RING_LAST_SAVE = "ring_last_save"
KEY_REBOOT = "reboot"
KEY_REPEATER_REBOOT = "repeater_reboot"
KEY_RECONNECT = "reconnect"
KEY_CLEANUP = "cleanup"

# Keys of the Wi-Fi radio sensors of an access point; the band is added to the unique id.
KEY_RADIO_CHANNEL = "radio_channel"
KEY_RADIO_UTILIZATION = "radio_utilization"
KEY_RADIO_NOISE = "radio_noise"
KEY_INTERNET_ACCESS = "internet_access"
KEY_WAKE_ON_LAN = "wake_on_lan"
KEY_ACCESS_PROFILE = "access_profile"
KEY_PRIORITY = "priority"
KEY_AUTO_WOL = "auto_wake_on_lan"
KEY_CLIENTS = "clients"
KEY_MESH_CONNECTED = "mesh_connected"
KEY_UPLINK = "uplink"
KEY_GUEST = "guest"
KEY_SIGNAL_STRENGTH = "signal_strength"
KEY_LINK_RATE_DOWNLOAD = "link_rate_download"
KEY_LINK_RATE_UPLOAD = "link_rate_upload"
KEY_WLAN_BAND = "wlan_band"
KEY_SSID = "ssid"

HOSTS_SERVICE = "Hosts1"
HOST_FILTER_SERVICE_PREFIX = "X_AVM-DE_HostFilter"
