// Force-included (-include) into every C++ file of the baseline builds. Emscripten 7's libc++ no longer
// provides these headers transitively, and the Azahar/Panda sources still rely on that in places.
#pragma once
#ifdef __cplusplus
#include <algorithm>
#include <cstdlib>
#include <cstring>
#include <exception>
#include <memory>
#include <string>
#include <type_traits>
#include <utility>
#include <vector>
#endif
