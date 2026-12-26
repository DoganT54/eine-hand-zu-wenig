# Eine Hand zu wenig

Ein Online-Koop-Spiel für 2 bis 4 Personen. Euer U-Boot ist undicht, es brennt,
und draußen warten Minen. Haltet acht Minuten durch, dann seid ihr im Hafen.

## Starten

**Am einfachsten:** Doppelklick auf `Spiel-starten.cmd`. Der Browser öffnet sich von allein.

**Oder im Terminal** in diesem Ordner:

```
npm start
```

Dann im Browser <http://localhost:3000> öffnen. Beenden mit `Strg + C`.

Nur beim allerersten Mal (oder auf einem neuen PC) vorher einmal `npm install` ausführen.
Die `.cmd`-Datei erledigt das selbst. Nötig ist [Node.js](https://nodejs.org) ab Version 24.

### Zusammen spielen

- **Allein ausprobieren:** zwei Browser-Tabs öffnen. Jeder Tab ist eine eigene Person.
- **Im selben WLAN:** Beim Start zeigt das Terminal eine Adresse wie `http://192.168.x.x:3000`.
  Die öffnen die anderen. Fragt Windows nach der Firewall, müsst ihr private Netzwerke erlauben.
- **Übers Internet:** siehe „Veröffentlichen“.

Eine Person öffnet einen Raum und gibt den vierstelligen Code weiter.
Sobald alle auf „Ich bin bereit“ klicken, geht es los.

## Steuerung

| Taste | Wirkung |
| --- | --- |
| `A` `D` | laufen |
| `W` `S` | klettern, am Steuer: Boot hoch und runter |
| `E` | benutzen, bei Reparaturen gedrückt halten |
| `Q` | Gegenstand ablegen |

Die Pfeiltasten gehen auch. Über der Figur steht immer, was `E` gerade tun würde.

## Regeln

- **Sieg:** 8 Minuten Fahrt bis zum Hafen. **Niederlage:** Das Boot ist voll Wasser.
- Steht der Motor, fährt das Boot nicht. Dann bleibt auch die Uhr stehen.
- Jeder trägt nur einen Gegenstand: Platte, Löscher oder Torpedo. Alle liegen im Lager.
- **Leck:** mit einer Platte 4 Sekunden `E` halten. Loslassen heißt von vorn anfangen.
- **Feuer:** mit dem Löscher `E` halten oder den Raum mit dem roten Ventil fluten. Ventil wieder zudrehen!
- **Motor:** Feuer in der Maschine macht ihn kaputt. Erst löschen, dann mit freien Händen `E` halten.
- **Pumpe:** läuft mit dem Motor von allein. Wer dort `E` hält, pumpt doppelt.
- **Brücke:** Das Sonar geht nur, wenn jemand am Steuer steht. Was im hellen Streifen liegt, trifft euch.
- **Torpedos:** aus dem Lager holen, vorn ins Rohr laden, abfeuern. Das Boot muss ungefähr auf Höhe des Ziels sein.
- Es wird mit der Strecke schwerer, und mit mehr Leuten passiert mehr.

Bricht die Verbindung ab, bleibt der Platz 60 Sekunden frei. Seite neu laden genügt.
War der Tab zu, gibt es auf der Startseite den Knopf „Zurück in Raum …“.

## Veröffentlichen (GitHub und Render)

1. Auf [github.com](https://github.com) anmelden und ein leeres Repository anlegen, ohne README und ohne .gitignore.
2. Im Projektordner ausführen, mit deiner eigenen Adresse:
   ```
   git remote add origin https://github.com/DEIN-NAME/eine-hand-zu-wenig.git
   git push -u origin main
   ```
3. Auf [render.com](https://render.com) anmelden, am einfachsten mit dem GitHub-Konto.
4. **New → Blueprint** wählen und das Repository verbinden. Render liest `render.yaml`:
   kostenloser Web Service, Region Frankfurt.
5. Nach dem ersten Bauen steht oben die Adresse, zum Beispiel `https://eine-hand-zu-wenig.onrender.com`.
   Die schickst du deinen Freunden.

Gut zu wissen beim kostenlosen Tarif (Stand Dezember 2026):

- Nach 15 Minuten ohne Besuch schläft der Server ein. Der nächste Aufruf dauert dann etwa eine Minute.
- Räume liegen nur im Arbeitsspeicher. Bei einem Neustart des Servers sind laufende Runden weg.
- Jeder neue `git push` veröffentlicht automatisch die neue Fassung.

## Für Neugierige

| Befehl | Zweck |
| --- | --- |
| `npm test` | alle automatischen Tests |
| `npm run check` | Typprüfung, Tests und Build gleichzeitig |
| `node tools/balance.ts` | Schwierigkeit mit Autopiloten messen |

- `server/` berechnet den ganzen Spielstand, `client/` zeichnet und nimmt Tasten entgegen,
  `shared/` enthält Bauplan, Bewegung und alle Zahlen zur Balance (`shared/rules.ts`).
- `?autopilot=1` hinter der Adresse lässt die eigene Figur von selbst spielen. Nur zum Testen gedacht.
- Der Port kommt aus der Umgebungsvariable `PORT`, sonst 3000.
