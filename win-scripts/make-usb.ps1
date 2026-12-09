# Assembles the USB bundle from the GAEMBOY build and mirrors it to the USB drive.
#   usage: .\make-usb.ps1 [-Drive D:]
# Leaves <drive>\3ds-emulator\games untouched (the user's game dump lives there).
param([string]$Drive = 'D:')
$bundle = 'C:\Users\lutra\git\baselines\usb-bundle'
$dist   = 'C:\Users\lutra\git\baselines\gaemboy-3ds-web\azahar-web\dist'
$repo   = 'C:\Users\lutra\git\baselines\gaemboy-3ds-web'

if (-not (Test-Path "$dist\gaemboy3ds.wasm")) { throw "no build in $dist" }
if (Test-Path "$bundle\site") { Remove-Item -Recurse -Force "$bundle\site" }
New-Item -ItemType Directory "$bundle\site" | Out-Null
Get-ChildItem $dist -File | Where-Object { $_.Name -notlike 'diag-*' } | Copy-Item -Destination "$bundle\site"
Copy-Item "$repo\LICENSE" "$bundle\site\LICENSE"
Copy-Item 'C:\Users\lutra\git\baselines\win-scripts\CHANGES.txt' "$bundle\site\CHANGES.txt"

$dest = Join-Path $Drive '3ds-emulator'
New-Item -ItemType Directory -Force $dest | Out-Null
robocopy $bundle $dest /MIR /XD games /NFL /NDL /NJH /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw "robocopy failed ($LASTEXITCODE)" }
$wasmSrc = (Get-FileHash "$bundle\site\gaemboy3ds.wasm").Hash
$wasmDst = (Get-FileHash "$dest\site\gaemboy3ds.wasm").Hash
if ($wasmSrc -ne $wasmDst) { throw 'copy verification failed' }
"copied to $dest at $(Get-Date -Format 'HH:mm'), wasm hash verified"
Get-ChildItem $dest -Recurse -File | Select-Object @{n='File';e={$_.FullName.Substring($dest.Length+1)}}, Length | Format-Table -AutoSize
