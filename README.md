# Taskflow – Kanban-Board fürs Studium

Reine Web-App (HTML/CSS/JavaScript), kein Build-Schritt nötig.

## In IntelliJ öffnen
1. *File → Open…* → Ordner `kanban-board` wählen.
2. `index.html` öffnen → oben rechts das Browser-Symbol anklicken (oder Rechtsklick → *Open In → Browser*).

## Struktur
- `index.html` – Aufbau der Seite und Dialoge
- `css/style.css` – Design (hell/dunkel automatisch nach Systemeinstellung)
- `js/app.js` – gesamte Logik (Daten, Drag & Drop, Filter, Export/Import)
- `icons/` – App-Symbol (Browser-Tab, Dock/Startbildschirm)

Daten werden im Browser (`localStorage`) gespeichert. Für Backups: *Export* / *Import* (JSON).
