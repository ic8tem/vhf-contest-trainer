# VHF Contest Trainer (SSB)

Simulatore di allenamento per contest VHF in fonia: stazioni che rispondono al tuo CQ in pileup,
voci maschili sintetizzate (EN, DE, RU, UK, FR, ES, SL, IT) con suono da ricevitore SSB.
Il suono ha i bassi tagliati e la banda passante 300–2800 Hz, con compressione del processore di
modulazione. Ci sono anche rumore di banda, scariche, QSB e AGC: i segnali forti, entro circa
350 km, quasi coprono il rumore; tra 500 e 1000 km sono bassi, vicini al rumore. La portata normale arriva a circa 1000 km.
Oltre, fino a circa 1100 km, ogni tanto passa qualcuno: o per aircraft scatter (sale per 10–25 secondi mentre passa un aereo,
con flutter veloce e un piccolo spostamento Doppler, poi sparisce nel rumore) o per qualche minuto di tropo buono (segnale stabile, poi cala). Quasi tutte le stazioni sono un po' fuori sintonia (in genere 40–100 Hz);
una parte casuale lo è fino a ±200 Hz.

## Avvio
Doppio clic su `VHFContestTrainer.exe`: è un file unico che contiene tutto (pagine, voci, riconoscimento vocale), non serve installare niente.
Se accanto all'exe c'è una cartella `web`, il trainer usa quella al posto di quella interna.
Si apre una finestra di Edge o Chrome su http://127.0.0.1:8973. Chiudi la finestra nera per uscire.

## Lingua del programma
In alto a destra nel setup scegli la lingua fra 38 (la scelta vale anche per la guida, per la verifica del database e per la finestra nera, e resta salvata).
Al primo avvio è quella del browser, se è fra le 38, altrimenti l'italiano. Le voci delle stazioni, i log e i file esportati non cambiano.

## Contest disponibili
| Profilo | Scambio | Punti |
|---|---|---|
| IARU R1 145 MHz | RS + progressivo + locator | km troncati + 1 |
| Contest Lazio | RS + progressivo + locator + provincia | km × coefficiente più alto (Nord ×1, Centro ×2, Sud/Lazio ×4, estero ×2) |
| Contest delle Sezioni ARI | RS + progressivo + locator + codice sezione (es. C11) | km × numero di sezioni (estero = 0) |
| IAC 144 | RS + locator (senza progressivo) | 1 pt/km + bonus 250/500/1000 per ogni nuovo quadrato italiano |
| Nazionale IT generico | RS + progressivo + locator + provincia | 1 pt/km |
| Multibanda 144 MHz – 24 GHz | RS + progressivo (uno per banda) + locator | km per banda; overall = 144 + somma(banda × coefficiente), coefficienti solo da 432 in su |

La provincia di ogni stazione è il capoluogo più vicino al suo locator, quindi è un'approssimazione.
Il 10% delle stazioni non è socio ARI e non passa la sezione.

Nel contest delle Sezioni ogni stazione ha una sezione ARI vicina a casa sua: le sezioni sono collocate nella loro città
(elenco ARI, coordinate da OpenStreetMap). Di solito è la più vicina al locatore, a volte un'altra entro una decina di km
(Torre del Greco: Portici, Pompei o Napoli). Le stazioni di sezione (IQ…) trasmettono dalla loro città. Se MY SEZ è vuoto non sei socio ARI e non passi la sezione.

## Uso con la tastiera (log interno)
Tutto si scrive in una sola riga, come in Tucnak:
- **Invio** a riga vuota oppure **F1**: CQ ("CQ contest IC8TEM QRZ?")
- scrivi il nominativo e premi **Invio**: gli passi il rapporto
- aggiungi ciò che ricevi, per esempio `S51VC 59012 JN76XP` (con `NA` o `C11` se serve), e premi **Invio**: il QSO va a log
- un pezzo di nominativo (`IK4`, `S5?`, `CJ?`) e **Invio**: fai lo spelling del pezzo e dici "QRZ?"; ripetono le stazioni che corrispondono e il pezzo resta nella riga, da completare
- **F5** o `?` per far ripetere, **F6** o `NR?` per il progressivo, **F7** o `LOC?` per locator, provincia o sezione
- **Esc** ferma la tua trasmissione (la stazione ne sente solo una parte: ripeti); se non stai trasmettendo pulisce la riga

## Velocità dello spelling
Nel setup, SPELLING SPEED ha cinque livelli: Molto lento, Lento, Normale, Veloce, Molto veloce.
La sesta scelta, **Misto**, dà a ogni stazione un ritmo diverso. Anche negli altri livelli ogni operatore
ha un suo ritmo, vicino a quello scelto.
Durante il contest usa i tasti **+** e **−**, oppure il pulsante VEL sopra la waterfall, per accelerare o rallentare.

## Pileup, waterfall e S&P
- In pileup rispondono da 1 a 6 stazioni quasi insieme, ognuna con il suo livello e la sua stonatura.
- Il pannello sotto il log è una **waterfall** della banda 144.150–144.400 MHz. Il pulsante ZOOM la porta a ±25 kHz intorno al VFO.
  Il VFO è il numero verde, la banda passante è la zona azzurra e la riga gialla RUN è la tua frequenza di CQ.
- **Rotella** del mouse sulla waterfall o sul VFO: 20 Hz a scatto. Con Shift 500 Hz, con Ctrl 5 kHz.
  Puoi usare anche le **frecce ↑↓** (20 Hz) e **PgUp/PgDn** (1 kHz).
  Con la rotella fai anche da RIT: centri le stazioni fuori sintonia nel run. "Δ" mostra lo scarto del segnale più forte.
- **Clic** su una traccia: ti sintonizzi su quella stazione in CQ. Scrivi il suo nominativo e premi Invio
  per chiamarla. Ti passa il rapporto; scrivi ciò che ricevi e premi di nuovo Invio: le passi il tuo e il QSO va a log.
- **RUN** ti riporta alla frequenza di CQ. Se fai CQ da un'altra frequenza, quella diventa la nuova frequenza di RUN.
- Nel setup, BAND ACTIVITY sceglie quante stazioni chiamano CQ in banda (0 = solo run). RUN FREQ è la tua frequenza iniziale.

## Stile delle voci
Nel setup, VOICE STYLE sceglie come parlano le stazioni:
- **Cantilena** (predefinito): l'85% degli operatori sono anziani e scandiscono ogni parola con una piccola salita e discesa. Il gruppo di parole scende di tono e l'ultima parola si allunga ("Italia, Como, Ottooo"). La voce ha un leggero tremolio e un po' di respiro.
- **Misto**: metà cantilena, metà speller neutro.
- **Speller neutro**: spelling piatto e regolare.

Oltre alle voci Piper e a Cosimo di Windows ci sono voci neurali Edge (Diego e Giuseppe in italiano, Guy e Thomas in inglese,
Christoph, Yves, Alvaro e Ostap per DE, FR, ES e UK), molto più naturali. Sono generate una volta sola: il trainer resta tutto offline.
Ogni stazione ha anche un suo timbro: più o meno di gola, a volte nasale, più cupa o più brillante, a volte con la voce roca.
Così la stessa voce sintetica sembra persone diverse.

## Lingue
Se il tuo nominativo è italiano, o il contest è nazionale, il 95% degli italiani risponde in italiano.
Lo spelling italiano alterna le parole italiane in uso (Ancona, Bologna, Como, Empoli, Firenze, Genova, Italia, Juventus, Livorno, Milano, Napoli, Otranto, Palermo, Queen, Roma, Savona, Torino, Udine, Venezia, Washington, Xilofono, Zara) con l'ICAO, anche nel locator. D, H, K e Y sono sempre ICAO.
Molti italiani dicono il prefisso tutto attaccato: "ikappa", "izeta", oppure con la cifra "itinove", "iessezero", "ikappadue".
Per IW al massimo "ivudoppia" (poi la cifra a parte). Altri usano l'ICAO ("India Kilo"). Ogni operatore ha la sua abitudine.
IK9 e IZ9 non esistono; IT si usa solo con il 9, IS solo con lo 0, IN e IV solo con il 3: i nominativi sbagliati sono tolti dal database.
Tedeschi, francesi, spagnoli, russi, ucraini e sloveni parlano a caso nella loro lingua, in inglese o in inglese con accento.

La tua voce segue la stazione che stai collegando: in italiano con gli italiani, in inglese (con accento italiano) con gli stranieri.
In CQ decide il contest: italiano nei contest nazionali, inglese nello IARU. Anche nei contest italiani ogni tanto chiama una stazione estera.

## Doppio (trasmetti sopra la stazione)
Se parti mentre la stazione sta ancora facendo lo spelling, lui non ti sente: sta trasmettendo.
Copia solo la parte del tuo messaggio che arriva dopo che ha finito. Se si è perso l'inizio, non ti ha copiato. Allora:
- a volte resta in silenzio e aspetta;
- più spesso, quando ha finito, ti chiede "again?".
Aspetta che finisca e ripeti il tuo messaggio (F2). Se logghi senza esserti fatto copiare, il QSO è errato ("NON COPIATO").
In S&P vale lo stesso: se chiami sopra il suo CQ non ti sente (a volte dice "QRZ?"). Se mandi il rapporto sopra il suo, te lo richiede.
Il QSO resta errato finché non glielo ripeti (F2 con il suo nominativo).

## QSO misti SSB/CW
RISPOSTE IN CW: alcune stazioni ti rispondono in telegrafia, con tono tra 300 e 800 Hz e velocità tra 16 e 28 WPM.
Ti passano il loro rapporto in RST ("5NN", "579"). Tu rispondi in fonia e passi 599 al posto di 59, come previsto dai regolamenti per il QSO misto.
Nel log il rapporto è a 3 cifre.

## Contest multibanda
Bande 144, 432, 1296, 2320, 5760, 10368, 24048 MHz. Cambio banda: Ctrl+↑ / Ctrl+↓ o il menu accanto al nome della banda (a QSO finito).
Ogni banda ha il suo progressivo; la stessa stazione si può rifare su un'altra banda. Più sali, meno stazioni e portata più corta
(a 24 GHz solo stazioni vicine). Punti: km per banda; overall = 144 + somma(banda × coefficiente). I coefficienti (solo da 432 in su)
si scrivono nel campo COEFFICIENTI OVERALL, per esempio "432=2 1296=3 2320=4".

## QRM in RUN
QRM IN RUN: una o più stazioni che non ti ascoltano fanno CQ e QSO 7 volte su 10 a 1 kHz sopra o sotto, 3 volte su 10 esattamente sulla tua frequenza
(quelle a 1 kHz le senti spostate nel filtro). Chi opera proprio sulla tua frequenza arriva 10 dB più basso: in VHF il QRM in isofrequenza è più debole che in HF. Leggero = 1 stazione, Forte = 2–3.

## Marconi Memorial (CW)
Nel setup, CONTEST = **Marconi Memorial CW**: il contest IARU R1 di novembre, solo CW su 144 MHz (segmento 144.025–144.150, run di default a 144.100).
Tutte le stazioni sono in CW, anche tu trasmetti in CW (F1, F2, Invio funzionano come sempre), scambio RST + progressivo + locatore, 1 punto per km.

## Allenarsi in CW
Con il Marconi (o con RISPOSTE IN CW) il setup mostra le impostazioni CW: **MY CW SPEED** (la tua velocità in WPM),
**CW SPEED STAZIONI** (lento 12–20, normale 16–28, veloce 22–32, molto veloce 28–40 WPM) e **CW PITCH** (il tuo tono di nota, da 400 a 1000 Hz).
Nel Marconi spariscono le impostazioni della voce e il CW Skimmer è sempre acceso. In gara:
- **F12** o il pulsante **FILTRO**: filtro CW stretto da 500 Hz sul pitch (le stazioni lontane dal pitch spariscono);
- **Ctrl+Invio**: trasmetti in CW il testo scritto nella riga (es. QRL?, TU, 73): le stazioni non reagiscono;
- la riga di log propone 599 come rapporto.
Le stazioni CW arrivano vicino al tuo pitch (±60 Hz), qualcuna più fuori (±250 Hz) da sintonizzare.

## Antenna direttiva
Interruttore **Antenna direttiva** (acceso di default): la tua antenna ha un fascio. Le stazioni nella direzione in cui punti
arrivano più forti (+4 dB), a 60° e oltre più deboli (−8 dB), dietro −5 dB; chi è fuori fascio sente meno anche il tuo CQ
e ti chiama più raramente. Si punta con **Ctrl+← / Ctrl+→** (±10°), **Ctrl+Shift** (±45°), con un clic sulla bussola
accanto alla banda o con la rotella sopra di essa. La direzione resta salvata.

## Aiuto database
Interruttore **Aiuto database** (spento di default): sotto i campi compare una riga che, mentre scrivi,
- per un pezzo di nominativo mostra i nominativi del database che lo contengono, con il loro locatore;
- per un locatore (4 o 6 caratteri) mostra direzione e distanza e le stazioni del database in quel locatore;
- segna in rosso **✓ A LOG** chi hai già lavorato, e chi hai già a log in quel locatore.

## Verifica del database
Nella pagina iniziale, scheda **DATABASE**: controlla il database delle stazioni incluso o un CSV scaricato dal robot IARU
(`"CALL";"LOCATOR"`). Segnala nominativi o locatori non validi, prefissi italiani inesistenti, locatori lontani dal paese
del prefisso e stesso nominativo con locatori distanti più di 100 km.
Per i nominativi sbagliati propone la **correzione**: il tasto sotto la cifra sulla tastiera (I22NNZ → IW2NNZ, la W è sotto il 2),
la cifra battuta due volte (IK33LLS → IK3LLS), la O scambiata con lo zero (0K1CL → OK1CL, DJOLM → DJ0LM), il trattino al posto
della barra (G8XVJ-P → G8XVJ/P). È **sicura** quando il nominativo corretto è già nel database a meno di 60 km dal locatore della riga:
in quel caso il CSV pulito lo tiene corretto invece di scartarlo.
Anche un locatore con un solo carattere diverso conta come conferma (IZ21BPN JN35NU → IZ1BPN, nel database a JN34NU).
La categoria **Forse un altro nominativo scritto male** trova i nominativi visti una volta sola, a un carattere da un nominativo
visto più volte nello stesso locatore (IZ3VTO → IZ3VTH, entrambi in JN54PF); i più probabili sono in cima.
Su ogni proposta premi **✓** (correggi) o **✗** (il nominativo è giusto): le tue scelte restano salvate e valgono per il CSV pulito. Puoi scaricare il CSV pulito e quello degli errori,
oppure **Usa nel trainer**: i prossimi contest useranno la versione pulita (si torna a quello incluso dallo stesso punto).
Con **Correggi con ADIF / EDI** carichi i tuoi log dei contest (anche più file): i nominativi nuovi vengono aggiunti e,
dove il database ha un locatore diverso da quello che hai loggato, vale il tuo log (l'elenco delle correzioni compare in alto).

## Trasmettere in CW
Se ti chiama una stazione in CW (anche negli altri contest), le tue risposte partono in CW: rapporto 599, progressivo e locatore.
Nella riga di log puoi scrivere 599 (o 5NN): è il rapporto, non il progressivo.

## Richieste di ripetizione
- **F6** o il pulsante **NR?**: chiedi di ripetere solo il progressivo. **F7** o **LOC?**: solo il locatore.
- Anche le stazioni a volte chiedono a te solo il progressivo, il locatore, la provincia o la sezione: premi **F2** (o Invio con la riga vuota) e mandi solo quello.
- Se correggi solo il nominativo dopo aver già mandato il rapporto, Invio trasmette solo il nominativo corretto: lui conferma (QSL) o ti corregge.
- Contest Sezioni: se MY SEZ ARI è vuoto, nel rapporto dici sempre "non socio"; le stazioni italiane senza sezione dicono "non socio" e nel log si scrive **NS**.

## CW Skimmer
Nel setup, l'interruttore **CW Skimmer** (spento di default) decodifica le stazioni che ti chiamano in CW.
Il decoder ascolta l'audio che senti tu, con rumore, QSB e QRM, e usa il modello neurale DeepCW (licenza MIT).
Il testo compare **in diretta**, lettera per lettera mentre la stazione trasmette, nella riga azzurra sotto la waterfall, e il nominativo accanto alla traccia, come in un vero skimmer:
solo a schermo, nella riga del log lo scrivi tu. Con segnali molto deboli (sotto circa −10 dB in 2,5 kHz) sbaglia lettere, come in aria.

## La mia voce
MY VOICE (TX) = **La mia voce registrata**: le tue trasmissioni (CQ, rapporto, richieste) usano le tue registrazioni
(alfabeto ICAO inglese, cifre inglesi e italiane, "five nine", "okay", "thanks", QRZ, slash/stroke, "please repeat number").
Il CQ è la tua frase registrata intera, quella corta; ogni 4 CQ senza risposta parte quella lunga (solo con MY CALL = IC8TEM).
Con le stazioni italiane e nei contest italiani i numeri sono in italiano. Le parole che non hai registrato le dice una voce sintetica inglese. Le registrazioni sono in `tools/myvoice/`:
per aggiungerne altre salva un WAV col nome di cosa dice (CQ, QRZ, TU, TNX, NR, LOC, AGN, PSE, QSL, ROGER, SLASH, PORT, CORR…)
e lancia `node build/build_myvoice.js`. La tua voce non viene mai usata per le altre stazioni.

## Rumori intermittenti
RUMORI INTERMITTENTI aggiunge disturbi locali che vanno e vengono, uno alla volta: il tic del recinto elettrico (ogni secondo circa, per uno o due minuti),
un'auto che passa (impulsi d'accensione che salgono e spariscono), una scarica su una linea elettrica (ronzio crepitante a 100 Hz),
una portante che scivola nel filtro, lo splatter di una stazione forte vicina e un alimentatore switching che si accende e si spegne.
Ogni tanto = in media uno ogni 80 secondi, Spesso = uno ogni 25 secondi.

## Le mie registrazioni (WAV di N1MM)
Nella scheda REGISTRAZIONI carichi i file WAV dei tuoi QSO registrati con N1MM (vanno bene anche altri programmi).
Il riconoscimento offline trova il nominativo e il punto in cui viene detto, poi tiene solo quel pezzo.
Se il nominativo è nel nome del file, come fa N1MM, usa quello. Con ▶ ascolti il pezzo scelto. Se il CALL è sbagliato o manca (rosso), correggilo.
Nel contest quelle voci vere ti chiamano: dopo, lo scambio lo fa la voce sintetica.
USO NEL CONTEST sceglie quante chiamate vengono dalle registrazioni, fino a "Solo le mie registrazioni".
I file restano solo su questo computer, dentro il browser.

## Voice Input (parli al microfono)
Attiva "Voice Input" e scegli la lingua del microfono. Parli come in aria:
- "CQ contest India Charlie Otto Tango Echo Mike QRZ?" fa partire il CQ
- "Sierra Five One Victor Charlie, five nine zero zero one, Juliett November Seven Zero Charlie November" passa il rapporto
- "say again" / "ripeti", "number?" / "numero?", "locator?" / "locatore?" chiedono una ripetizione
- quando nella riga hai nominativo, numero e locator, "QSL grazie" mette il QSO a log

- un pezzo di nominativo seguito da "QRZ?" ("India Kilo Quattro QRZ?") è una chiamata parziale

Usa le cuffie, altrimenti il microfono sente l'audio del simulatore.

**MIC ENGINE** sceglie il motore di riconoscimento:
- **Offline (Vosk)**, predefinito: funziona senza internet, sul tuo PC. I modelli sono in `web/models`: inglese 41 MB, italiano 50 MB.
  Riconosce solo il vocabolario del contest: alfabeto ICAO, alfabeto italiano delle città, cifre, CQ, QRZ, QSL, ripeti, numero, locatore.
  Il primo avvio richiede qualche secondo per caricare il modello.
- **Online (Edge/Chrome)**: il riconoscimento del browser, che invia l'audio al servizio online.

Con il motore offline, per la lettera Q dì "Queen" o "Quebec" ("Quarto" si confonde con "quattro").

## N1MM Logger+ / QARTest
1. In N1MM: Config > Configure Ports > **Broadcast Data**. Spunta Radio, Contacts ed External Call Lookup, con destinazione `127.0.0.1:12060`.
   In QARTest: Opzioni > **External Broadcast Data**. Attiva QSO, Call Lookup (anche "Send when call is updated") e Radio info, con IP 127.0.0.1 e porta 12060.
2. Nel setup del trainer scegli LOGGER = N1MM o QARTest.
3. I tasti funzione del logger (F1 CQ, F2 scambio…) vengono riconosciuti dal fatto che il logger trasmette
   e dalla didascalia del tasto (CQ, TU, AGN, NR?, LOC?). Il QSO registrato nel logger viene valutato dal trainer.
   Se trasmetti con il PTT del microfono, il logger non lo segnala: usa anche Voice Input oppure i tasti del trainer.

## Ricostruire le voci
`node build/build_clips.js [voce ...]` usa Piper (in `tools/`), la voce Windows "Cosimo" e le voci Edge (`tools/edgetts`, serve internet solo qui).
Dopo build in parallelo: `node build/merge_manifest.js`.
`node build/build_db.js <file.csv>` aggiorna il database nominativi;locator.
