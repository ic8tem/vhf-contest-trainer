#!/usr/bin/env bash
# Pacchetto .deb di VHF Contest Trainer: programma in /opt/vhf-contest-trainer, comando vhf-contest-trainer, voce di menu.
# Uso: make-deb.sh <amd64|arm64> <versione> <eseguibile> <cartella di uscita>
set -euo pipefail
R="$(mktemp -d)"; chmod 755 "$R"; I="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p "$R"/{DEBIAN,opt/vhf-contest-trainer,usr/bin,usr/share/applications,usr/share/icons/hicolor/256x256/apps} "$4"
install -m 755 "$3" "$R/opt/vhf-contest-trainer/VHFContestTrainer"
install -m 644 "$I/../app/LEGGIMI.md" "$I/../app/web/models/DEEPCW_LICENSE.txt" "$R/opt/vhf-contest-trainer/"
ln -s /opt/vhf-contest-trainer/VHFContestTrainer "$R/usr/bin/vhf-contest-trainer"
sed 's/^Exec=.*/Exec=vhf-contest-trainer/' "$I/vhf-contest-trainer.desktop" > "$R/usr/share/applications/vhf-contest-trainer.desktop"
echo "Icon=vhf-contest-trainer" >> "$R/usr/share/applications/vhf-contest-trainer.desktop"
install -m 644 "$I/linux/vhf-contest-trainer.png" "$R/usr/share/icons/hicolor/256x256/apps/"
cat > "$R/DEBIAN/control" <<EOC
Package: vhf-contest-trainer
Version: $2
Section: hamradio
Priority: optional
Architecture: $1
Installed-Size: $(du -sk "$R" | cut -f1)
Depends: libc6, libgcc-s1, libstdc++6, xdg-utils
Maintainer: IC8TEM <ic8tem@users.noreply.github.com>
Homepage: https://github.com/ic8tem/vhf-contest-trainer
Description: VHF contest simulator (SSB and CW) with voices
 Simulatore di contest VHF in SSB e CW: pileup, spelling, QSO misti. Funziona senza internet.
EOC
dpkg-deb --root-owner-group -Zxz --build "$R" "$4/vhf-contest-trainer_$2_$1.deb"
rm -rf "$R"
