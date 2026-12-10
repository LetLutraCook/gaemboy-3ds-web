# (Re)starts a test Edge with a brand-new throwaway profile and DevTools on -Port.
# Only touches Edge processes started with a profile under the scratchpad's edge-test-* folders.
#   usage: .\fresh-edge.ps1 [-Port 9333] [-Url about:blank] [-Angle default|d3d11|gl|vulkan|swiftshader]
param([int]$Port = 9333, [string]$Url = 'about:blank', [string]$Angle = 'default', [switch]$Keep, [string]$JsFlags = '', [switch]$Uncapped, [switch]$AsIpad, [switch]$Visible, [switch]$Brave)
$scratch = 'C:\Users\lutra\AppData\Local\Temp\claude\s\703363640356\scratchpad'
$prof = Join-Path $scratch "edge-test-$Port"
if ($Brave) { $prof += '-brave' }
Get-CimInstance Win32_Process -Filter "Name='msedge.exe' OR Name='brave.exe'" |
    Where-Object { $_.CommandLine -like "*--user-data-dir=$prof*" } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep -Milliseconds 800
if (-not $Keep -and (Test-Path $prof)) { Remove-Item -Recurse -Force $prof -ErrorAction SilentlyContinue }
$edge = (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe').'(default)'
if ($Brave) { $edge = 'C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe' }
$args = @("--user-data-dir=$prof", "--remote-debugging-port=$Port", '--no-first-run', '--no-default-browser-check',
    '--mute-audio', '--window-size=1280,900', '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--disable-domain-blocking-for-3d-apis', '--disable-gpu-process-crash-limit', '--autoplay-policy=no-user-gesture-required')
# No window unless asked: the user works on this PC while tests run.
if (-not $Visible) { $args += '--headless=new' }
if ($Angle -ne 'default') { $args += "--use-angle=$Angle" }
if ($Uncapped) { $args += '--disable-gpu-vsync', '--disable-frame-rate-limit' }
if ($AsIpad) { $args += '"--user-agent=Mozilla/5.0 (iPad; CPU OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1"', '--touch-events=enabled' }
if ($JsFlags) { $args += "--js-flags=$JsFlags" }
if ($env:BROWSER_FLAGS) { $args += $env:BROWSER_FLAGS.Split(' ') }
if ($env:BROWSER_MAP) { $args += "--ignore-certificate-errors", "`"--host-resolver-rules=MAP $env:BROWSER_MAP`"" }
if ($env:BROWSER_UA) { $args += "`"--user-agent=$env:BROWSER_UA`"" }
$args += $Url
Start-Process $edge -ArgumentList $args
for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Milliseconds 500
    try { Invoke-WebRequest -UseBasicParsing "http://127.0.0.1:$Port/json/version" | Out-Null; "edge ready on $Port ($Angle)"; exit 0 } catch {}
}
throw "edge did not start on $Port"
