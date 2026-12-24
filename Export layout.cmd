@echo off
setlocal
set "runner=%LOCALAPPDATA%\Programs\Meshy\resources\node\node.exe"
if not exist "%runner%" set "runner=node.exe"
echo TERRACE  /  Local file export
echo Copy the code under Local export in the editor, then paste it here.
echo Press Enter without pasting to export the two original examples.
"%runner%" "%~dp0src\export.cjs"
pause
