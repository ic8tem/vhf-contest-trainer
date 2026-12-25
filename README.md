# VHF Contest Trainer

Simulatore di contest VHF in SSB (come Morse Runner, ma con le voci): pileup, spelling in italiano e inglese,
QSO misti SSB/CW, QRM, aircraft scatter e tropo, contest IARU, Lazio, Sezioni ARI, IAC, nazionale e multibanda 144 MHz – 24 GHz.

- `app/web` — l'applicazione (HTML/JS, voci, modelli Vosk, database stazioni)
- `app/host` — server .NET 8 che la serve e la apre nel browser (exe unico)
- `build` — script che generano voci, database e sezioni ARI
- `tools/edgetts` — sintesi con le voci neurali Edge

Istruzioni d'uso: [app/LEGGIMI.md](app/LEGGIMI.md) e la guida `app/web/help.html`.

## Compilare l'exe unico

```powershell
Compress-Archive -Path app/web/* -DestinationPath app/host/web.zip -Force
cd app/host
dotnet publish -c Release -r win-x64 -o ../build_out_single
```
Per Linux e macOS: `-r linux-x64`, `-r osx-arm64` (Apple Silicon) o `-r osx-x64` (Intel).

## Build automatiche
A ogni push su `main` (o sul ramo di lavoro) GitHub Actions (`.github/workflows/build.yml`) compila per Windows, Linux e macOS
e pubblica i file nella pre-release **anteprima-<ramo>**: installer Windows (Inno Setup, `installer/`), exe unico,
tar.gz per Linux, zip con l'app per macOS (non firmata).

`.github/workflows/altri-pacchetti.yml` aggiunge alla release: Linux ARM64, `.deb`, `.rpm` (Fedora, openSUSE), pacchetto Arch,
`.txz` (Slackware), AppImage, exe per Windows ARM e a 32 bit. Parte con il tag `vX.Y.Z` e dal ramo `altri-pacchetti`.

## Traduzioni
L'italiano è la lingua di partenza: i testi italiani nelle pagine e in `T('...')` sono le chiavi. Le altre 37 lingue stanno in `app/web/lang`
(`<codice>.txt` per l'interfaccia, `help-<codice>.txt` per la guida): UTF-8, una voce per riga, testo italiano, tabulazione, traduzione.
Una voce mancante si vede in italiano. Dopo aver cambiato un testo:

```
node tools/controlla_lingue.js --chiavi    # riscrive gli elenchi delle chiavi e controlla tutte le lingue
```
Come le altre pagine, i file finiscono in `web.zip` e quindi nell'exe.

## Rigenerare le clip vocali
`build/lexicon.js` contiene le parole da sintetizzare. Dopo una modifica (es. Quebec italiano "Chiubèc", "non socio")
rigenera le clip con `node build/build_clips.js` sul PC dove sono installati Piper ed Edge TTS.
Finché le clip non sono rigenerate, le voci italiane dicono "Queen" per la Q e "N S" al posto di "non socio".

### Voce slovena (stazioni S5)
`sl_artur` è il modello Piper `sl_SI-artur-medium`; origine e licenze in `app/web/voices/CREDITI-VOCE-SL.txt`. Per rigenerarla su Linux:

```
pip install piper-tts==1.3.0        # e il modello .onnx con il suo .onnx.json in tools/voices
PIPER=$PWD/build/piper_linux.py node build/build_clips.js sl_artur
```

## Componenti di terze parti
- CW Skimmer: modello DeepCW (https://github.com/e04/deepcw-engine), licenza MIT, vedi `app/web/models/DEEPCW_LICENSE.txt`.
- Voce slovena: modello Piper sl_SI-artur-medium (ppisljar) dal corpus ARTUR 1.0 (CLARIN.SI); clip con licenza CC BY-SA 4.0, vedi `app/web/voices/CREDITI-VOCE-SL.txt`.
