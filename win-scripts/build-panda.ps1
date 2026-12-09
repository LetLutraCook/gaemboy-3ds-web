# Windows build of the panda3ds-wasm baseline. Mirrors panda3ds-wasm/scripts/build-core.sh (same CMake options),
# but uses Ninja and the Emscripten toolchain file directly. Output: panda3ds-wasm/build-core/AlberWeb.{js,wasm}
#   usage: .\build-panda.ps1 [-Reconfigure] [-Jobs 6]
param([switch]$Reconfigure, [int]$Jobs = 6)
# No $ErrorActionPreference = 'Stop' (see build-gaemboy.ps1); failures are caught through $LASTEXITCODE.
$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
$env:EMSDK_QUIET = '1'
. C:\Users\lutra\git\emsdk\emsdk_env.ps1 | Out-Null
if (-not $env:EMSDK) { throw 'emsdk environment not set up' }

$Root      = 'C:/Users/lutra/git/baselines/panda3ds-wasm'
$Build     = "$Root/build-core"
$Toolchain = ($env:EMSDK -replace '\\', '/') + '/upstream/emscripten/cmake/Modules/Platform/Emscripten.cmake'

if ($Reconfigure -or -not (Test-Path "$Build/CMakeCache.txt")) {
    cmake -S "$Root/Panda3DS" -B $Build -G Ninja `
        "-DCMAKE_TOOLCHAIN_FILE=$Toolchain" "-DCMAKE_CROSSCOMPILING_EMULATOR=$env:EMSDK_NODE" `
        -DCMAKE_BUILD_TYPE=Release `
        "-DCMAKE_CXX_FLAGS=-include C:/Users/lutra/git/baselines/win-scripts/libcxx-compat.h" `
        -DENABLE_VULKAN=OFF -DENABLE_METAL=OFF -DENABLE_DISCORD_RPC=OFF -DENABLE_LUAJIT=OFF `
        -DENABLE_RENDERDOC_API=OFF -DENABLE_FASTMEM=OFF -DENABLE_GIT_VERSIONING=OFF -DENABLE_WAYLAND=OFF `
        -DENABLE_OPENGL=ON -DOPENGL_PROFILE=OpenGLES -DDYNARMIC_USE_BUNDLED_EXTERNALS=ON
    if ($LASTEXITCODE -ne 0) { throw "configure failed ($LASTEXITCODE)" }
}

# Only AlberWeb: it is the one target web/index.html loads (../build-core/AlberWeb.js + .wasm).
cmake --build $Build --target AlberWeb -j $Jobs
if ($LASTEXITCODE -ne 0) { throw "build failed ($LASTEXITCODE)" }
Get-ChildItem $Build -Filter 'AlberWeb.*' | Select-Object Name, Length | Format-Table -AutoSize
