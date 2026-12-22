*** Settings ***
Documentation       Screenshots for the guide. Not part of the test run: robot capture/
...                 Starts the demo app like tests/__init__.robot does.
Library             pabot.PabotLib
Library             ../resources/NorthwindApp.py
Suite Setup         Run Setup Only Once    Start Northwind Tickets
Suite Teardown      Run Teardown Only Once    Stop Northwind Tickets
