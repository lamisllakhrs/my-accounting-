@echo off
setlocal EnableExtensions
pushd "%~dp0"
set "moneyMapRuntime=%CD%\.php-runtime"
set "moneyMapPhp="
set "moneyMapDownloaded="
set "moneyMapPort=8767"
if defined MONEY_MAP_TEST_PORT set "moneyMapPort=%MONEY_MAP_TEST_PORT%"

if exist "%moneyMapRuntime%\php.exe" goto portable
for /f "delims=" %%P in ('where php.exe 2^>nul') do if not defined moneyMapPhp set "moneyMapPhp=%%P"
if not defined moneyMapPhp goto download
"%moneyMapPhp%" -r "exit(PHP_VERSION_ID >= 80100 ? 0 : 1);" >nul 2>&1
if errorlevel 1 goto download
goto launch

:download
set "moneyMapDownloaded=1"
echo Getting the official PHP runtime. This is only needed the first time.
powershell.exe -NoLogo -NoProfile -Command "$ErrorActionPreference='Stop'; $root=$env:moneyMapRuntime; [IO.Directory]::CreateDirectory($root) | Out-Null; $zip=[IO.Path]::Combine($root,'php.zip'); curl.exe --fail --silent --show-error --location 'https://downloads.php.net/~windows/releases/archives/php-8.6.0-nts-Win32-vs18-x64.zip' --output $zip; if ($LASTEXITCODE -ne 0) { throw 'PHP download failed.' }; $hasher=[Security.Cryptography.SHA256]::Create(); $stream=[IO.File]::OpenRead($zip); try { $hash=[BitConverter]::ToString($hasher.ComputeHash($stream)).Replace('-','') } finally { $stream.Dispose(); $hasher.Dispose() }; if ($hash -ne 'D4783FFFE1F4AB072600DAFF1622A7A2DF936957A787A338C59E3DBD4D846D98') { throw 'PHP download checksum did not match.' }; tar.exe -xf $zip -C $root; if ($LASTEXITCODE -ne 0) { throw 'PHP extraction failed.' }; [IO.File]::Delete($zip)"
if errorlevel 1 goto failure

:portable
set "moneyMapPhp=%moneyMapRuntime%\php.exe"
"%moneyMapPhp%" -n -v >nul 2>&1
if errorlevel 1 (
    if defined moneyMapDownloaded goto failure
    goto download
)

:launch
set "moneyMapUrl=http://127.0.0.1:%moneyMapPort%/"
echo Open %moneyMapUrl% in your browser.
echo Keep this window open while using Money Map.
if defined MONEY_MAP_TEST_PORT goto server
start "" /b powershell.exe -NoLogo -NoProfile -Command "for ($attempt=0; $attempt -lt 16; $attempt++) { try { $response=Invoke-WebRequest -UseBasicParsing -Uri ($env:moneyMapUrl+'api.php?action=read') -TimeoutSec 1; if ($response.StatusCode -eq 200 -and ($response.Content | ConvertFrom-Json).report.month) { Start-Process $env:moneyMapUrl; break } } catch { Start-Sleep -Milliseconds 350 } }"

:server
if /i "%moneyMapPhp%"=="%moneyMapRuntime%\php.exe" goto portableServer
"%moneyMapPhp%" -d upload_max_filesize=5M -d post_max_size=6M -S 127.0.0.1:%moneyMapPort% -t public
goto finished

:portableServer
"%moneyMapPhp%" -n -d upload_max_filesize=5M -d post_max_size=6M -S 127.0.0.1:%moneyMapPort% -t public

:finished
if errorlevel 1 goto failure
popd
exit /b 0

:failure
echo Money Map could not start. See README.md for the Windows setup details.
popd
if not defined MONEY_MAP_TEST_PORT pause
exit /b 1
