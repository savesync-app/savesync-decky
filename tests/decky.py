"""A stand-in for the `decky` module Decky Loader gives plugins, for tests."""

import logging
import os

DECKY_PLUGIN_DIR = os.environ.get("DECKY_PLUGIN_DIR", ".")
DECKY_USER_HOME = os.environ.get("DECKY_USER_HOME", os.path.expanduser("~"))
DECKY_PLUGIN_LOG_DIR = os.environ.get("DECKY_PLUGIN_LOG_DIR", ".")
DECKY_PLUGIN_VERSION = os.environ.get("DECKY_PLUGIN_VERSION", "")
logger = logging.getLogger("decky")
