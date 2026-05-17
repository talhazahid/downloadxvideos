@echo off
setlocal enabledelayedexpansion

rem Prefer the repo-local JDK (downloaded into .tmp/jdk17) so builds are reproducible.
set "SCRIPT_DIR=%~dp0"
set "JDK_ROOT=%SCRIPT_DIR%.tmp\jdk17"

if exist "%JDK_ROOT%\\" (
  for /d %%D in ("%JDK_ROOT%\\jdk-*") do (
    set "JAVA_HOME=%%D"
  )
)

if not defined JAVA_HOME (
  echo ERROR: JDK not found. Expected under "%JDK_ROOT%\\jdk-*"
  echo Either install JDK 17 and set JAVA_HOME, or re-create ".tmp\\jdk17".
  exit /b 1
)

call "%SCRIPT_DIR%gradlew.bat" :app:assembleDebug --no-daemon
