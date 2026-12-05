B=https://huggingface.co/rhasspy/piper-voices/resolve/main
for v in en/en_US/joe/medium/en_US-joe-medium en/en_GB/northern_english_male/medium/en_GB-northern_english_male-medium de/de_DE/thorsten/medium/de_DE-thorsten-medium de/de_DE/karlsson/low/de_DE-karlsson-low ru/ru_RU/denis/medium/ru_RU-denis-medium es/es_MX/ald/medium/es_MX-ald-medium fr/fr_FR/upmc/medium/fr_FR-upmc-medium uk/uk_UA/ukrainian_tts/medium/uk_UA-ukrainian_tts-medium es/es_ES/carlfm/x_low/es_ES-carlfm-x_low; do
 n=$(basename $v); exp=$(curl -sI "$B/$v.onnx" | grep -i '^x-linked-size' | tr -dc 0-9)
 ( for i in 1 2 3 4 5 6 7 8; do have=$(stat -c %s voices/$n.onnx 2>/dev/null || echo 0); [ "$have" = "$exp" ] && break; curl -sL -C - --speed-limit 20000 --speed-time 20 -o voices/$n.onnx "$B/$v.onnx"; done; echo "$n $(stat -c %s voices/$n.onnx)/$exp" ) &
done; wait
