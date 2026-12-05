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
dotnet publish -c Release -o ../build_out_single
```
