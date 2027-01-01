#!/usr/bin/env bash
# 把 promo/work/ 里的各镜头与配乐合成宣传片：promo/feibai-promo.mp4
# 完整重做一遍：
#   node promo/render.mjs cues all && node promo/render.mjs final all --w 2560
#   python3 promo/score.py promo/work/cues.json promo/work/score.wav && bash promo/build.sh
# 扑翅的相位从上一个镜头接着走，不随开镜归零：cues 与 final 的镜头要按同样的顺序一次跑完，翅声才对得上画面
set -euo pipefail
cd "$(dirname "$0")"
order=(drop portrait skim fei colour dive gorge1 gorge2 gorge3 gorge4 dusk lamps lanterns flock bai moon title)
: > work/list.txt
for id in "${order[@]}"; do echo "file '$id.mkv'" >> work/list.txt; done
# aq-mode=3 给暗部和淡墨多分码率，避免渐变处出现色带
nice -n 5 ffmpeg -hide_banner -loglevel warning -stats -y -f concat -safe 0 -i work/list.txt -i work/score.wav \
  -map 0:v -map 1:a -c:v libx264 -preset "${PRESET:-slow}" -crf "${CRF:-20}" -pix_fmt yuv420p -profile:v high -x264-params "aq-mode=3:deblock=-1,-1:keyint=120" \
  -vf setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709 \
  -c:a aac -b:a 256k -movflags +faststart feibai-promo.mp4
