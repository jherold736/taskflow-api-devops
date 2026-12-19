# TaskFlow API – Projekt DevOps i CI/CD

**TaskFlow API** to lekka aplikacja webowa do zarządzania zadaniami (lista *to-do*), składająca się z backendu **REST API** (Node.js + Express), relacyjnej bazy danych **PostgreSQL** oraz przejrzystego, jednoplikowego **panelu webowego** dostępnego w przeglądarce.

Głównym celem projektu jest wdrożenie kompletnego, powtarzalnego procesu **DevOps i CI/CD**, który eliminuje ręczne kroki i problem *„u mnie działa”*:
- **Konteneryzacja** – aplikacja i baza działają w izolowanych kontenerach Docker, dzięki czemu uruchamiają się identycznie na każdym komputerze.
- **Powtarzalność środowiska i trwałość danych** – jeden plik `docker-compose.yml` stawia cały zestaw usług, a baza PostgreSQL zachowuje dane nawet po usunięciu i przebudowaniu kontenerów.
- **Automatyzacja CI/CD w Jenkinsie** – każda zmiana w kodzie może zostać automatycznie pobrana z GitHuba, przetestowana, spakowana w nowy obraz Dockera, oznaczona kolejnym numerem wersji (`v1.0.x`), wdrożona i sprawdzona pod kątem poprawności działania (*Health Check*).

---

## Architektura i przepływ pracy CI/CD

Poniższy diagram przedstawia pełną drogę zmiany – od utworzenia gałęzi w Git aż po uruchomienie zaktualizowanej aplikacji w Dockerze bez utraty danych w bazie:

```text
+-------------------------------------------------------------------------+
| 1. GIT / GITHUB                                                         |
|    branch feat/* (lub docs/*)  --->  Pull Request  --->  gałąź main     |
+-------------------------------------------------------------------------+
                                      |
                                      v
+-------------------------------------------------------------------------+
| 2. JENKINS CI/CD (kontener: taskflow-jenkins, port :8080)               |
|    [Checkout] -> [Environment Check] -> [Install] -> [Test]             |
|               -> [Build & Deploy]    -> [Health Check]                  |
+-------------------------------------------------------------------------+
                                      |
             APP_VERSION=v1.0.${BUILD_NUMBER} + docker compose up
                                      v
+-------------------------------------------------------------------------+
| 3. DOCKER DESKTOP (projekt: taskflow-api-devops)                        |
|                                                                         |
|   +---------------------------------+   +----------------------------+  |
|   | kontener: api (:3000)           |-->| kontener: db (PostgreSQL)  |  |
|   | taskflow-api-devops-api-1       |   | taskflow-api-devops-db-1   |  |
|   | REST API + Panel WWW            |   | baza: taskflow (:5432)     |  |
|   +---------------------------------+   +-------------+--------------+  |
|                                                       |                 |
|                                                       v                 |
|                                         +----------------------------+  |
|                                         | wolumen: postgres_data     |  |
|                                         | (trwałe dane zadań)        |  |
|                                         +----------------------------+  |
+-------------------------------------------------------------------------+
```

### Rola poszczególnych kontenerów

W środowisku działają równolegle trzy niezależne kontenery:
- **`taskflow-api-devops-api-1`** – kontener z właściwą aplikacją Node.js/Express. Udostępnia API pod adresem `http://localhost:3000`, serwuje panel webowy (`public/index.html`) i komunikuje się z bazą danych.
- **`taskflow-api-devops-db-1`** – kontener z bazą danych PostgreSQL 16. Przechowuje tabelę `tasks` w trwałym wolumenie `postgres_data`, dzięki czemu zadania nie znikają po restarcie czy aktualizacji aplikacji.
- **`taskflow-jenkins`** – niezależny kontener z serwerem CI/CD Jenkins dostępnym na porcie `8080`. Posiada zainstalowanego Node.js 20, Docker CLI i Docker Compose oraz dostęp do socketu Dockera (`/var/run/docker.sock`), co pozwala mu automatycznie testować kod i wdrażać kontenery aplikacji.

---

## Szczegółowy opis zrealizowanych elementów

### 1. Aplikacja, panel webowy (UI) i testy

- **Backend REST API (`src/app.js`, `src/db.js`, `src/server.js`)**:
  - Przy starcie serwera (`src/server.js`) ładowana jest konfiguracja przez `dotenv/config` oraz uruchamiana funkcja `initDb()`, która automatycznie tworzy tabelę `tasks` (`CREATE TABLE IF NOT EXISTS`). W razie chwilowego braku bazy serwer loguje ostrzeżenie i nie przerywa działania, dzięki czemu `/health` i panel WWW nadal odpowiadają.
  - Dostępne endpointy HTTP:

    | Metoda | Ścieżka | Opis | Kody odpowiedzi |
    | --- | --- | --- | --- |
    | `GET` | `/health` | Zwraca status usługi, nazwę serwisu oraz aktualną wersję (`APP_VERSION`) | `200` |
    | `GET` | `/tasks` | Zwraca listę wszystkich zadań posortowaną od najnowszych (`id DESC`) | `200`, `500` |
    | `POST` | `/tasks` | Waliduje niepusty `title` i zapisuje nowe zadanie w PostgreSQL | `201`, `400`, `500` |
    | `PATCH` | `/tasks/:id` | Przełącza status wykonania zadania (`completed = NOT completed`) | `200`, `400`, `404`, `500` |
    | `DELETE` | `/tasks/:id` | Usuwa zadanie o podanym `id` z bazy danych | `204`, `400`, `404`, `500` |

- **Panel webowy (`public/index.html`)**:
  - Zbudowany jako pojedynczy plik w czystym HTML + CSS + Vanilla JS (bez zewnętrznych bibliotek i bundlerów).
  - Zawiera pasek statusu pobierający na żywo dane z `GET /health` (status API oraz numer wersji), formularz dodawania zadań, listę z możliwością odhaczania i usuwania oraz czytelny baner ostrzegawczy w razie braku połączenia z PostgreSQL.
  - Usuwanie zadania zabezpieczono własnym, estetycznym **modalem potwierdzenia** (bez użycia natywnego `window.confirm()`), z bezpiecznym wstawianiem treści zadania przez `textContent` (ochrona przed XSS) oraz obsługą zamykania przez kliknięcie tła lub klawisz `Escape`.

- **Testy automatyczne (`tests/health.test.js`, `tests/tasks.test.js`)**:
  - Łącznie **9 testów jednostkowych** w **Jest + Supertest** (1 test endpointu `/health` oraz 8 testów CRUD dla `/tasks`: pobieranie, tworzenie, walidacja pustego/brakującego tytułu, przełączanie statusu, usuwanie oraz obsługa `404`).
  - Moduł `src/db.js` jest mockowany (`jest.mock`), dzięki czemu `npm test` zawsze przechodzi szybko i niezawodnie bez konieczności uruchamiania bazy PostgreSQL (kluczowe w środowisku CI/CD).

### 2. Konteneryzacja (`Dockerfile`, `.dockerignore`)

- **`Dockerfile`**:
  - Korzysta z lekkiego obrazu bazowego **`node:20-alpine`**.
  - Wykorzystuje **cache warstw Dockera**: najpierw kopiuje wyłącznie `package*.json` i instaluje same zależności produkcyjne (`npm ci --omit=dev`), a dopiero potem kopiuje kod z `src/` i `public/`. Zmiana samego kodu nie wymusza ponownej instalacji pakietów npm.
  - Dba o **bezpieczeństwo**: aplikacja uruchamiana jest na koncie nieuprzywilejowanego użytkownika **`USER node`** (nie jako `root`), z odpowiednimi uprawnieniami plików (`--chown=node:node`).
  - Posiada wbudowany **`HEALTHCHECK`**, który co 10 sekund odpytuje `http://127.0.0.1:3000/health` – dzięki temu Docker na bieżąco monitoruje, czy API odpowiada poprawnie.
- **`.dockerignore`**:
  - Wyklucza z kontekstu budowania obrazu katalogi i pliki zbędne w produkcji (`node_modules`, `.git`, `.gitignore`, `.env`, `.env.*`, `tests`, `README.md`, logi, katalog `jenkins` oraz `Jenkinsfile`). Przyspiesza to budowanie, zmniejsza rozmiar obrazu i zapobiega przypadkowemu wyciekowi plików środowiskowych.

### 3. Orkiestracja i trwałość bazy (`docker-compose.yml`)

- Definicja w nowoczesnym formacie Compose (bez przestarzałego pola `version`) uruchamia dwa serwisy:
  - **`db`** – obraz `postgres:16-alpine` z bazą `taskflow`, trwałym nazwanym wolumenem **`postgres_data:/var/lib/postgresql/data`** oraz sprawdzeniem gotowości (`healthcheck`) poleceniem `pg_isready -U postgres -d taskflow`.
  - **`api`** – budowany z lokalnego `Dockerfile`, wystawiony na porcie `3000:3000`, z regułą **`depends_on: condition: service_healthy`** (uruchamia się dopiero, gdy PostgreSQL jest w pełni gotowy przyjmować połączenia).
- Zmienna **`APP_VERSION=${APP_VERSION:-v1.0.0-docker}`** pozwala dynamicznie wstrzykiwać numer wersji z zewnątrz (np. z Jenkinsa) bez modyfikowania kodu aplikacji.

### 4. Jenkins CI/CD (`jenkins/`, `Jenkinsfile`)

- **Środowisko Jenkinsa (`jenkins/Dockerfile`, `jenkins/docker-compose.jenkins.yml`)**:
  - Oddzielny kontener `taskflow-jenkins` oparty o `jenkins/jenkins:lts`, rozbudowany o **Node.js 20 LTS**, **Docker CLI** (`docker-ce-cli`) oraz **Docker Compose Plugin** (z dynamicznym wykrywaniem wydania Debiana przez `$VERSION_CODENAME`).
  - Działa niezależnie od `docker-compose.yml` aplikacji, z własnym wolumenem `jenkins_home`, podpiętym `/var/run/docker.sock` oraz wpisem `host.docker.internal:host-gateway` do weryfikacji wdrożonego API.
- **Pipeline as Code (`Jenkinsfile`)**:
  - Definicja potoku CI/CD znajduje się bezpośrednio w repozytorium (Jenkins pobiera `Jenkinsfile` z gałęzi `*/main`).
  - Ustawiono opcje `timestamps()` (znaczniki czasu w logach) oraz `disableConcurrentBuilds()` (ochrona przed równoległymi wdrożeniami).
  - Pipeline automatycznie ustawia wersję **`APP_VERSION = "v1.0.${BUILD_NUMBER}"`** oraz stałą nazwę projektu **`COMPOSE_PROJECT_NAME = 'taskflow-api-devops'`**, co gwarantuje aktualizację istniejących kontenerów bez utraty wolumenu `postgres_data`.
  - **6 etapów pipeline'u**:
    1. **`Checkout`** – pobranie aktualnego kodu z repozytorium Git.
    2. **`Environment Check`** – wypisanie docelowej `APP_VERSION` oraz wersji `node`, `npm`, `docker` i `docker compose`.
    3. **`Install`** – deterministyczna instalacja zależności przez `npm ci`.
    4. **`Test`** – uruchomienie wszystkich 9 testów jednostkowych (`npm test`). Jeśli którykolwiek test nie przejdzie, wdrożenie zostaje przerwane.
    5. **`Build & Deploy`** – przebudowa i uruchomienie kontenerów z nową wersją (`APP_VERSION="${APP_VERSION}" docker compose -p "${COMPOSE_PROJECT_NAME}" up --build -d`).
    6. **`Health Check`** – pętla ponowień (do 10 prób co 3 s) odpytująca `http://host.docker.internal:3000/health` i wypisująca odpowiedź JSON; brak odpowiedzi kończy build niepowodzeniem.
  - Blok `post` loguje podsumowanie dla `success` i `failure` i ma przygotowane miejsce na integrację z webhookiem Discord/Slack.
  - Poprawność całego procesu została zweryfikowana w praktyce: pierwszy build Jenkinsa (`#1`) automatycznie zbudował i wdrożył wersję **`v1.0.1`**, zachowując wszystkie istniejące zadania w bazie PostgreSQL.

### 5. Git Workflow

Praca nad projektem prowadzona jest w uporządkowanym modelu gałęzi funkcjonalnych (*feature branch workflow*) scalanych do `main` wyłącznie przez **Pull Requesty**:
- `feat/api` – backend Express, warstwa PostgreSQL, panel webowy i testy jednostkowe,
- `feat/docker` – konteneryzacja (`Dockerfile`, `.dockerignore`, `docker-compose.yml`) oraz modal potwierdzenia usuwania w UI,
- `feat/jenkins-pipeline` – kontener Jenkinsa i deklaratywny `Jenkinsfile`,
- `docs/readme` – kompletna dokumentacja projektu.

---

## Pokrycie kryteriów zaliczeniowych i punktacji

| Obszar / Kryterium | Punkty | Status | Powiązane pliki | Krótkie uzasadnienie |
| --- | :---: | :---: | --- | --- |
| 1. Aplikacja REST API, panel WWW i testy automatyczne | `1.0 pkt` | ✅ Zrobione | `src/app.js`, `src/db.js`, `src/server.js`, `public/index.html`, `tests/*.test.js` | Pełny CRUD `/tasks`, `/health` z wersją, panel WWW z modalem usuwania (ochrona XSS) oraz 9 przechodzących testów (Jest + Supertest z mockiem DB). |
| 2. Konteneryzacja aplikacji (Docker) | `1.0 pkt` | ✅ Zrobione | `Dockerfile`, `.dockerignore` | Lekki obraz `node:20-alpine`, cache warstw (`npm ci --omit=dev`), `USER node`, `HEALTHCHECK` i wykluczenia w `.dockerignore`. |
| 3. Orkiestracja wielokontenerowa i trwałość bazy | `1.0 pkt` | ✅ Zrobione | `docker-compose.yml` | Serwisy `api` i `db` (PostgreSQL 16), `depends_on: service_healthy` (`pg_isready`), trwały wolumen `postgres_data` i dynamiczny `APP_VERSION`. |
| 4. Pipeline CI/CD w Jenkins (*Pipeline as Code*) | `1.0 pkt` | ✅ Zrobione | `Jenkinsfile`, `jenkins/Dockerfile`, `jenkins/docker-compose.jenkins.yml` | 6-etapowy deklaratywny pipeline, automatyczne testy, wersjonowanie `v1.0.${BUILD_NUMBER}` i wdrożenie bez utraty danych (zweryfikowane buildem `#1` -> `v1.0.1`). |
| 5. Powiadomienia o statusie buildu (Discord / Slack) | `+0.5 pkt` | ⬜ Planowane | `Jenkinsfile` (sekcja `post`) | Przygotowane placeholdery `TODO` w blokach `post { success / failure }` do podpięcia webhooka Discord lub Slack. |
| 6. Analiza jakości i bezpieczeństwa kodu (SonarCloud / SonarQube) | `+0.5 pkt` | ⬜ Planowane | `Jenkinsfile`, `sonar-project.properties` (planowane) | Zaplanowany dodatkowy etap analizy statycznej kodu oraz Quality Gate w pipeline CI/CD. |

**Aktualny postęp projektu: `4.0 / 5.0 pkt`** (wszystkie 4 kluczowe filary działają produkcyjnie; pozostałe `+1.0 pkt` stanowią zaplanowane rozszerzenia).

---

## Struktura repozytorium (mapa plików)

```text
taskflow-api-devops/
├── src/
│   ├── app.js                            # Konfiguracja Express, serwowanie public/ i endpointy REST (/health, /tasks)
│   ├── db.js                             # Pula połączeń PostgreSQL (pg.Pool) i inicjalizacja tabeli tasks (initDb)
│   └── server.js                         # Punkt startowy serwera (dotenv, inicjalizacja bazy i nasłuch na porcie)
├── public/
│   └── index.html                        # Jednoplikowy panel webowy (HTML + CSS + Vanilla JS) z modalem usuwania
├── tests/
│   ├── health.test.js                    # Test jednostkowy endpointu GET /health
│   └── tasks.test.js                     # 8 testów jednostkowych CRUD /tasks z zamockowaną bazą danych
├── jenkins/
│   ├── Dockerfile                        # Obraz Jenkinsa (jenkins/jenkins:lts + Node.js 20 + Docker CLI + Compose)
│   └── docker-compose.jenkins.yml        # Niezależna definicja kontenera taskflow-jenkins (porty 8080/50000)
├── Dockerfile                            # Produkcyjny obraz aplikacji TaskFlow API (node:20-alpine, USER node, HEALTHCHECK)
├── .dockerignore                         # Lista plików wykluczonych z kontekstu budowania obrazu Dockera
├── docker-compose.yml                    # Orkiestracja kontenerów aplikacji (api) i bazy PostgreSQL (db + postgres_data)
├── Jenkinsfile                           # Deklaratywny pipeline CI/CD (6 etapów + automatyczne wersjonowanie)
├── package.json                          # Metadane projektu, zależności i skrypty (start, dev, test)
├── package-lock.json                     # Zablokowane wersje zależności (deterministyczne npm ci)
├── .env.example                          # Przykładowe zmienne środowiskowe (PORT, DATABASE_URL, APP_VERSION)
├── .gitignore                            # Reguły ignorowania plików przez Git (m.in. node_modules, .env)
└── README.md                             # Dokumentacja projektu
```

---

## Instrukcja uruchomienia krok po kroku

### Wymagania wstępne

- **Git** – do pobrania repozytorium.
- **Docker Desktop** (z włączonym silnikiem Docker oraz Docker Compose) – do uruchomienia aplikacji, bazy PostgreSQL i Jenkinsa.
- *(Opcjonalnie)* **Node.js 20+** – jeśli chcesz uruchamiać testy jednostkowe (`npm test`) lub serwer lokalnie poza kontenerem.

### 1. Pobranie repozytorium

```bash
git clone https://github.com/jherold736/taskflow-api-devops.git
cd taskflow-api-devops
```

### 2. Uruchomienie aplikacji i bazy PostgreSQL (Docker Compose)

```bash
docker compose up --build -d
```

Sprawdź, czy oba kontenery działają i osiągnęły status `healthy`:

```bash
docker compose ps
```

Po uruchomieniu aplikacja jest dostępna pod adresami:
- **Panel webowy**: `http://localhost:3000`
- **Healthcheck API**: `http://localhost:3000/health`
- **Lista zadań (JSON)**: `http://localhost:3000/tasks`

### 3. Bezpieczne zatrzymanie kontenerów (bez utraty danych)

```bash
docker compose down
```

> **Uwaga:** NIE dodawaj flagi `-v` (`docker compose down -v`), chyba że świadomie chcesz **trwale usunąć** wolumen `postgres_data` i wyczyścić całą bazę danych! Zwykłe `docker compose down` usuwa tylko kontenery i sieć, zachowując wszystkie zapisane zadania.

### 4. Podgląd zawartości bazy danych przez `psql`

Aby podejrzeć zadania zapisane bezpośrednio w PostgreSQL wewnątrz działającego kontenera `db`:

```bash
docker compose exec db psql -U postgres -d taskflow -c "SELECT * FROM tasks;"
```

### 5. Uruchomienie testów jednostkowych

Testy korzystają z mocka bazy danych, więc nie wymagają uruchomionego PostgreSQL:

```bash
npm ci
npm test
```

### 6. Uruchomienie i konfiguracja Jenkinsa (CI/CD)

1. Zbuduj i uruchom kontener Jenkinsa (niezależnie od kontenerów aplikacji):

   ```bash
   docker compose -f jenkins/docker-compose.jenkins.yml up --build -d
   ```

2. Otwórz interfejs Jenkinsa w przeglądarce pod adresem `http://localhost:8080`.
3. Odczytaj jednorazowe hasło startowe administratora wygenerowane wewnątrz kontenera:

   ```bash
   docker exec taskflow-jenkins cat /var/jenkins_home/secrets/initialAdminPassword
   ```

4. Przejdź przez kreator konfiguracji (*Install suggested plugins* -> utwórz konto administratora).
5. Utwórz nowe zadanie (**New Item** -> typ **Pipeline**, np. `taskflow-api-pipeline`):
   - W sekcji **Pipeline** wybierz **Definition: `Pipeline script from SCM`**.
   - **SCM**: `Git`, **Repository URL**: `https://github.com/jherold736/taskflow-api-devops.git`.
   - **Branch Specifier**: `*/main`.
   - **Script Path**: `Jenkinsfile`.
6. Zapisz konfigurację i kliknij **Build Now** – Jenkins przejdzie przez wszystkie 6 etapów, wdroży nową wersję aplikacji (`v1.0.<numer_buildu>`) i zweryfikuje jej działanie na `/health`.

*(Aby zatrzymać Jenkinsa bez utraty jego konfiguracji i historii buildów, użyj `docker compose -f jenkins/docker-compose.jenkins.yml down` – bez flagi `-v`.)*
