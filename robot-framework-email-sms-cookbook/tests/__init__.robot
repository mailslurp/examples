# <gen>rf_init_suite
*** Settings ***
Documentation       Starts Northwind Tickets once for the whole run and stops it at the end. Under
...                 Pabot every process runs this file, so Run Setup Only Once lets the first one
...                 start the app and Run Teardown Only Once lets the last one stop it.
Library             pabot.PabotLib
Library             ../resources/NorthwindApp.py
Suite Setup         Run Setup Only Once    Start Northwind Tickets
Suite Teardown      Run Teardown Only Once    Stop Northwind Tickets
Test Timeout        2 minutes
# </gen>
