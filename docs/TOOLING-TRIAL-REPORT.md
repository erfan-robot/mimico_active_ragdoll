# Ragdoll: Architektur-Graph vs. konventionelle Quelltextnavigation

Stand 28.12.2026. Kleine reale TypeScript-Migrationen, kein synthetischer
Coding-Benchmark. Gleiche Deno-Version, unveränderte native Regressionstests,
ähnliche Ausgangsgröße und unveränderte Browser-Schnittstellen. Plantool ist in
allen drei Durchläufen aktiv; die Kontrollgruppe verzichtet ausschließlich beim
Programmieren auf den Architektur-Kontext. Der abschließende statische
Architektur-Build ist Teil der Projektprüfung, auch im Kontrolllauf.

## Ergebnisse

| Messgröße | RAG-99 mit Graph | RAG-100 mit Graph | RAG-101 ohne Graph |
|---|---:|---:|---:|
| Ursprüngliche JS-Zeilen / Module | 182 / 2 | 195 / 2 | 214 / 1 |
| Planung und Kontext bis Coding | 39,1 s | 40,7 s | 30,5 s |
| Coding bis grüne Typprüfung | 63,1 s | 43,0 s | 59,0 s |
| Coding inkl. Testanpassung | 81,8 s | 56,7 s | 87,5 s |
| Planung + Coding inkl. Testanpassung | 120,9 s | 97,3 s | 118,0 s |
| Fehler beim ersten Typecheck | 10 | 0 | 1 |
| Gezielte Tests | 5/5, 4,1 s | 6/6, 5,2 s | 7/7, 8,0 s |
| Volltests | 71/71, 42,5 s | 71/71, 42,5 s | 71/71, 44,0 s |
| Statischer Build + Graph | 1,5 s | 1,4 s | 1,8 s |
| Browserprüfung | 4,3 s | 4,8 s | 7,2 s* |
| GitHub Runner-Wartezeit / Build | 6 s / 78 s | 7 s / 89 s | 5 s / 64 s |

\* Kontrolllauf prüft zusätzlich einen vorbereiteten Interaktions-Cue.
9.140 Vergleichsabfragen zwischen alter und neuer Implementierung sind exakt
identisch. Alle drei Durchläufe bestehen die reale Solo-/Fight-Browserprüfung
und die unveränderten nativen Tests. Beim zweiten Durchlauf wurde eine frische
Cloud-Umgebung aufgebaut (105,4 s separat; nicht Teil der Coding-Zeit).

Der Kontroll-PR [#18](https://github.com/erfan-robot/mimico_active_ragdoll/pull/18)
beendete die unabhängige CI erfolgreich: 46 s Testschritt (Build 64 s,
Wartezeit 5 s). Main-Build 72 s, davon 53 s Testschritt, mit 15 s
Runner-Wartezeit; Pages-Deployment erfolgreich. Solo, Fight und Architektur-JSON
zeigen dieselbe geprüfte Revision `42fe39a24fe1040ab467b13381cb9c54cb2eb939`.

## Kontextbefund

- RAG-99: 1,27 s Graph-Abruf, 6/6 vorab benannte Eingaben bei 64 kB, ebenso bei
  48 kB; vier manuelle zusätzliche Dateien.
- RAG-100: 1,49 s Graph-Abruf, 6/7 bei 64 kB, 7/7 bei 96 kB; acht zusätzliche
  Dateien. Der fehlende große Aufrufer war ausdrücklich als ausgelassen
  gekennzeichnet.
- RAG-101: Kein Graph-Aufruf während der Implementierung. Git-Suche plus zehn
  direkte Dateizugriffe. Rund 95 kB serialisierte selektierte Dateiinhalte
  (lokaler Abruf, nicht gemessene Modell-Input-Tokens).
- Reiner Dateiabruf ist bei bekannten Pfaden sehr schnell. Der Graph kann
  Abhängigkeiten und Rückreferenzen entdecken; er ist kein schnellerer
  Datei-Reader. Die Graph-Kontextpakete plus lokal gelesene Zusatzdateien
  waren in diesen kleinen Aufgaben nicht offensichtlich kleiner als die
  konventionelle Auswahl. Keine gemessenen Tokenkosten.

## Ehrliche Bewertung

Die beiden Graph-Durchläufe benötigen im Mittel rund 109,1 s für Planung und
Coding, die Kontrolle 118,0 s. Der Abstand von 8,9 s ist schon mit der während
der Kontrollimplementierung ausgeführten genehmigten PR17-Merge-Operation
vergleichbar (Connector-Laufzeit 9,0 s); zusätzlich unterscheiden sich Aufgaben,
Dateizahl, Fehler und Kontextvertrautheit. Die Wall-Zeit umfasst Tool- und
Assistant-Wartezeiten; exakte aktive Inferenzzeit ist nicht verfügbar.
**Der Versuch beweist daher keine Zeitersparnis und insbesondere keinen
kausalen Prozentwert.** Die Arbeitsleistung ist sichtbar, der Graph ist jetzt
funktional hilfreich für unbekannte Abhängigkeiten, nicht nachweislich schneller
für diese überschaubaren Migrationen. Ich würde ihn selektiv verwenden, nicht
als verpflichtenden Umweg für jedes Ticket. Die bereits bestehenden
Plantool-Abhängigkeiten und Prüfkommandos bleiben nützlich.

Für einen belastbaren Vergleich: mindestens mehrere gleichartige eingefrorene
Tickets, getrennte frische Agentenkontexte zufällig mit/ohne Graph, identisches
Modell, Zeit-/Tokenbudget und Ausgangscommit, identische unabhängige Tests;
Messung korrekter abgeschlossener Tickets statt nur Laufzeit. Den gleichen
Agenten dieselbe Aufgabe zweimal erledigen zu lassen wäre durch Lerneffekte
verzerrt. Keine automatische Übernahme bloß aufgrund dieser Stichprobe.

## Messprotokolle

- [RAG-99](evidence/rag99-migration-measurement-2026-12-28.json)
- [RAG-100](evidence/rag100-second-graph-trial-2026-12-28.json)
- [RAG-101](evidence/rag101-conventional-control-2026-12-28.json)
