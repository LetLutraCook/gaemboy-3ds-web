# Windows build of the GAEMBOY 3DS Web baseline. Mirrors gaemboy-3ds-web/azahar-web/scripts/build.sh
# (same compile and link flags), but uses Ninja and the Emscripten toolchain file directly.
#   usage: .\build-gaemboy.ps1 [-Reconfigure] [-Jobs 8]
param([switch]$Reconfigure, [int]$Jobs = 8)
# No $ErrorActionPreference = 'Stop': in PowerShell 5.1 it turns any native stderr line (emsdk's banner,
# CMake warnings) into a terminating error. Failures are caught through $LASTEXITCODE instead.
$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
$env:EMSDK_QUIET = '1'
. C:\Users\lutra\git\emsdk\emsdk_env.ps1 | Out-Null
if (-not $env:EMSDK) { throw 'emsdk environment not set up' }

$Root      = 'C:/Users/lutra/git/baselines/gaemboy-3ds-web'
$Here      = "$Root/azahar-web"
$Az        = "$Root/third_party/azahar-full"
$Build     = "$Root/build-azahar-wasm"
$Dist      = "$Here/dist"
$Toolchain = ($env:EMSDK -replace '\\', '/') + '/upstream/emscripten/cmake/Modules/Platform/Emscripten.cmake'

# Native wasm exceptions/longjmp, as upstream. The prefix map strips local paths from __FILE__ strings.
$CFlags = "-pthread -fwasm-exceptions -sSUPPORT_LONGJMP=wasm -ffile-prefix-map=$Root/="
$LinkFlags = @(
    '-pthread', '-fwasm-exceptions', '-sSUPPORT_LONGJMP=wasm',
    '-sPTHREAD_POOL_SIZE=navigator.hardwareConcurrency+8', '-sMIN_WEBGL_VERSION=2', '-sMAX_WEBGL_VERSION=2',
    '-sFULL_ES3=1', '-sOFFSCREENCANVAS_SUPPORT=1',
    '-sALLOW_MEMORY_GROWTH=1', '-sALLOW_TABLE_GROWTH=1', '-sINITIAL_MEMORY=1024MB', '-sMAXIMUM_MEMORY=4GB',
    '-sSTACK_SIZE=8MB', '-sDEFAULT_PTHREAD_STACK_SIZE=2MB',
    '-sMODULARIZE=1', '-sEXPORT_ES6=1', '-sEXPORT_NAME=createGaemboy3DS', '-sENVIRONMENT=web,worker',
    '-sFORCE_FILESYSTEM=1', '-lworkerfs.js', '-lidbfs.js',
    '-sEXPORTED_FUNCTIONS=_main,_malloc,_free,_gb3ds_state,_gb3ds_state_size,_gb3ds_tick,_gb3ds_run_frame,_gb3ds_net_ring,_gb3ds_camera_buffer,_gb3ds_microphone_active,_gb3ds_save_state_file,_gb3ds_load_state_file,_gb3ds_cheat_count,_gb3ds_cheat_name,_gb3ds_cheat_code,_gb3ds_cheat_enabled,_gb3ds_cheat_add,_gb3ds_cheat_set_enabled,_gb3ds_cheat_remove,_gb3ds_cheat_clear',
    '-sEXPORTED_RUNTIME_METHODS=FS,WORKERFS,IDBFS,wasmMemory,addRunDependency,removeRunDependency,UTF8ToString'
) -join ' '
if ($env:PROFILE -eq '1') { $LinkFlags += ' --profiling-funcs' }

if ($Reconfigure -or -not (Test-Path "$Build/CMakeCache.txt")) {
    cmake -S $Az -B $Build -G Ninja `
        "-DCMAKE_TOOLCHAIN_FILE=$Toolchain" "-DCMAKE_CROSSCOMPILING_EMULATOR=$env:EMSDK_NODE" `
        -DCMAKE_BUILD_TYPE=Release -DENABLE_GENERIC=ON -DENABLE_LIBRETRO=ON `
        -DENABLE_OPENGL=ON -DENABLE_VULKAN=OFF -DENABLE_SOFTWARE_RENDERER=ON `
        -DENABLE_TESTS=OFF -DENABLE_LTO=OFF -DCITRA_WARNINGS_AS_ERRORS=OFF `
        -DCITRA_USE_PRECOMPILED_HEADERS=OFF -DENABLE_MICROPROFILE=OFF `
        "-DCMAKE_C_FLAGS=$CFlags" "-DCMAKE_CXX_FLAGS=$CFlags -include C:/Users/lutra/git/baselines/win-scripts/libcxx-compat.h" `
        "-DGAEMBOY3DS_FRONTEND=$Here/frontend/gaemboy3ds_web.cpp" `
        "-DGAEMBOY3DS_LINK_FLAGS=$LinkFlags"
    if ($LASTEXITCODE -ne 0) { throw "configure failed ($LASTEXITCODE)" }
}

cmake --build $Build --target gaemboy3ds -j $Jobs
if ($LASTEXITCODE -ne 0) { throw "build failed ($LASTEXITCODE)" }

New-Item -ItemType Directory -Force $Dist | Out-Null
$out = Get-ChildItem -Path "$Build/bin" -Recurse -Include gaemboy3ds.js, gaemboy3ds.wasm
if ($out.Count -lt 2) { throw "build outputs not found under $Build/bin" }
$out | Copy-Item -Destination $Dist -Force
Copy-Item "$Here/web/*" $Dist -Force
Get-ChildItem $Dist | Select-Object Name, Length | Format-Table -AutoSize
