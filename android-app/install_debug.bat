@echo off
setlocal enabledelayedexpansion

set "SCRIPT_DIR=%~dp0"
set "JAVA_HOME=%SCRIPT_DIR%.tmp\jdk17\jdk-17.0.17+10"

call "%SCRIPT_DIR%gradlew.bat" :app:installDebug --no-daemon
