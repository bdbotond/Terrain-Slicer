@echo off
setlocal
set "runner=%LOCALAPPDATA%\Programs\Meshy\resources\node\node.exe"
if not exist "%runner%" set "runner=node.exe"
echo TERRACE  /  Starting local editor server...
"%runner%" "%~dp0src\serve.cjs"
pause
