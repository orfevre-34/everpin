# 自分のテストが残したブラウザ（--user-data-dir=/tmp/hp-…）と、テスト用の画面だけを、プロセスIDで止める
for p in $(pgrep -f 'user-data-dir=/tmp/hp-'; pgrep -f 'Xvfb :1[0-9][0-9] -screen 0 1400x900x24'); do kill -9 $p 2>/dev/null; done; sleep 1
for f in /tmp/.X1[0-9][0-9]-lock; do [ -e "$f" ] && ! kill -0 $(cat $f) 2>/dev/null && rm -f $f; done; true
