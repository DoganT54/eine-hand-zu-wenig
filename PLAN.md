# Plan: Eine Hand zu wenig

- [x] **Phase 1:** Projekt, Lobby, Raumcode, Laufen und Klettern zu zweit
- [x] **Phase 2:** Gegenstände, Lecks, Wasser, Pumpe
- [x] **Phase 3:** Feuer, Motor, Ventile, Sieg und Niederlage
- [ ] **Phase 4:** Brücke, Sonar, Gegner, Torpedos
- [ ] **Phase 5:** Grafik, Sound, kurze Anleitung im Spiel, Balance
- [ ] **Phase 6:** Vorbereitung für Render (kostenloser Web Service, Frankfurt)
- [ ] **Abschluss:** ganze Runde zu zweit, Sieg, Niederlage, Wiederbeitritt, Konsole ohne Fehler
- [ ] **Veröffentlichen:** GitHub und Render, erst nach Zustimmung

## Entscheidungen

- Die 8 Minuten sind Fahrzeit. Steht der Motor, bleibt auch die Uhr stehen.
  So gibt es genau ein Ziel (Hafen) und genau eine Niederlage (Boot voll Wasser).
- Der Server rechnet 40-mal pro Sekunde und verschickt 20 Spielstände pro Sekunde.
- Die eigene Figur wird im Browser vorausberechnet und sanft korrigiert,
  andere Figuren laufen 110 ms verzögert und dadurch flüssig.
- Räume gibt es nur im Arbeitsspeicher. Startet der Server neu, sind sie weg.
