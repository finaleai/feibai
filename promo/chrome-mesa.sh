#!/bin/bash
# 无显卡时渲染成片用：把 Chromium 的软件渲染器换成 Mesa llvmpipe，同一画面比自带的 SwiftShader 快两倍多
a=(); for x in "$@"; do case "$x" in --use-angle=swiftshader) a+=(--use-gl=angle --use-angle=gl-egl);; --enable-unsafe-swiftshader) ;; *) a+=("$x");; esac; done
export LIBGL_ALWAYS_SOFTWARE=1 GALLIUM_DRIVER=llvmpipe LP_NUM_THREADS="${LP_NUM_THREADS:-16}" EGL_PLATFORM=surfaceless
exec chromium "${a[@]}"
