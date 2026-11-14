# Health Monitoring Software: materiały, ryzyka, metryki i wymagania

> Zadanie: **Create Health Monitoring Software for Astronauts on Space Missions** (NASA Space Apps 2026, poziom *Intermediate*).
> Pełna treść zadania: [details.md](details.md).
> Źródło listy materiałów: zakładka **Resources** na https://www.spaceappschallenge.org/2026/challenges/health-monitoring-software/?tab=resources
> Pobrano: 2026-11-14. Organizatorzy zapowiadają, że przed hackathonem mogą dojść kolejne materiały.

## 1. Lista materiałów z zakładki Resources

Na stronie jest zastrzeżenie: *„NASA does not endorse any non-U.S. Government entity… participants must comply with any data use parameters of that specific website.”*

### NASA Data & Resources

| Materiał | URL | Opis ze strony zadania |
|---|---|---|
| 5 Hazards of Human Spaceflight | https://www.nasa.gov/hrp/hazards/ | Podstawowe informacje HRP o głównych zagrożeniach i linki do szczegółowych artykułów |
| Risks of Human Spaceflight | https://www.nasa.gov/hrp/risks/ | Podstawowe informacje HRP o głównych ryzykach i linki do raportów o każdym ryzyku |
| Ongoing HRP Research in Space | https://www.nasa.gov/hrp/ongoing-hrp-research/ | Artykuły o trwających badaniach Human Research Program |

### Space Agency Partner Resources: CSA (Canadian Space Agency)

| Materiał | URL | Opis ze strony zadania |
|---|---|---|
| Monitoring Radiation for Astronaut Health | https://www.asc-csa.gc.ca/eng/news/articles/2026/2026-02-26-monitoring-radiation-astronaut-health.asp | Jak CSA monitoruje promieniowanie, kanadyjskie technologie pomiaru ekspozycji |
| Why Do We Conduct Science Experiments in Space? | https://www.asc-csa.gc.ca/eng/iss/science/why-do-we-conduct-science-experiments-in-space.asp | Dlaczego badania na ISS służą zdrowiu astronautów i ludzi na Ziemi |

---

## 2. Podsumowanie każdego materiału

### 2.1 NASA: 5 Hazards of Human Spaceflight
Strona zaktualizowana 2026-06-12. Według HRP zagrożenia *„can feed off one another and exacerbate effects on the human body”*. Bada się je w analogach naziemnych, w laboratoriach i na ISS.

| # | Zagrożenie | Co mówi źródło | Dane liczbowe | Szczegóły |
|---|---|---|---|---|
| 1 | **Space radiation** | Niewidoczne, *„one of the most hazardous aspects of spaceflight”* | brak | [hazard-space-radiation](https://www.nasa.gov/hrp/hazard-space-radiation/) |
| 2 | **Isolation & confinement** | Długi pobyt w małej przestrzeni wywołuje reakcje behawioralne. Załogę trzeba starannie dobrać, wyszkolić i wspierać | „months or years” | [hazard-isolation-and-confinement](https://www.nasa.gov/hrp/hazard-isolation-and-confinement/) |
| 3 | **Distance from Earth** | Instrukcje, zaopatrzenie i pomoc medyczna z Ziemi są coraz trudniej dostępne. Kluczowe są *planning and self-sufficiency* | Mars średnio **140 mln mil** od Ziemi; misja **ok. 3 lata** (Księżyc: 3 dni) | [hazard-distance-from-earth](https://www.nasa.gov/hrp/hazard-distance-from-earth/) |
| 4 | **Gravity fields** | Mięśnie, kości, ucho wewnętrzne i narządy adaptują się do każdej zmiany grawitacji: na stacji, na Księżycu, na Marsie i po powrocie | Mars: **3/8 g** przez **do 2 lat** | [hazard-gravity-fields](https://www.nasa.gov/hrp/hazard-gravity-fields/) |
| 5 | **Hostile/closed environments** | Ekosystem statku: temperatura, ciśnienie, oświetlenie, hałas, mikroby, odpowiedź immunologiczna | brak | [hazard-hostile-closed-environments](https://www.nasa.gov/hrp/hazard-hostile-closed-environments/) |

### 2.2 NASA: Risks of Human Spaceflight
Strona zaktualizowana 2026-07-21. Wymienia 17 ryzyk w 3 grupach. Strona **nie podaje** ocen ryzyka (macierzy LxC ani kolorów). Mówi tylko, że skutki zależą od celu misji: LEO, Księżyc albo Mars.

**Fizjologia człowieka (11)**

| Ryzyko | Istota | Co można monitorować w aplikacji |
|---|---|---|
| [Altered Immune System Responses](https://www.nasa.gov/reference/risk-of-altered-immune-system-responses/) | Stres reaktywuje uśpione wirusy (np. półpasiec), pojawiają się wysypki | objawy skórne, temperatura, poziom stresu |
| [Altered Sensorimotor & Vestibular Function](https://www.nasa.gov/reference/risk-of-altered-sensorimotor-and-vestibular-function/) | Choroba lokomocyjna, zawroty głowy, koordynacja oko–ręka i chód | ankieta objawów, testy równowagi i reakcji |
| [Cardiovascular Adaptations](https://www.nasa.gov/reference/risk-of-cardiovascular-adaptations/) | Zmiana krążenia i pracy serca, większe ryzyko zdarzeń sercowo-naczyniowych | tętno, ciśnienie krwi, USG |
| [Decompression Sickness](https://www.nasa.gov/reference/risk-of-decompression-sickness/) | Pęcherzyki azotu przy przejściu do skafandra o niższym ciśnieniu (EVA) | checklista objawów po EVA |
| [Host-Microorganism Interactions](https://www.nasa.gov/reference/risk-of-host-microorganism-interactions/) | Zmiany mikrobiomu skóry i jelit, większe ryzyko chorób | objawy GI i skórne |
| [Hypoxia](https://www.nasa.gov/reference/risk-of-hypoxia/) | Procedury chroniące przed DCS podczas EVA zwiększają ryzyko łagodnej hipoksji | SpO₂, objawy |
| [Inadequate Food & Nutrition](https://www.nasa.gov/reference/risk-of-inadequate-food-and-nutrition/) | Zbilansowana dieta, trwałość i smak żywności | dziennik posiłków, kalorie, masa ciała, glukoza |
| [Injury & Compromised Performance from EVA](https://www.nasa.gov/reference/risk-of-injury-and-compromised-performance-from-extravehicular-activity-eva/) | Zmęczenie poznawcze, urazy, niski O₂ i wysoki CO₂ | zmęczenie, testy poznawcze, urazy |
| [Reduced Cardiorespiratory & Musculoskeletal Fitness](https://www.nasa.gov/reference/risk-of-reduced-cardiorespiratory-and-musculoskeletal-fitness/) | Ćwiczenia przeciwdziałają utracie gęstości kości, siły mięśni i wydolności | log treningów, testy siły i wydolności |
| [SANS](https://www.nasa.gov/reference/risk-of-spaceflight-associated-neuro-ocular-syndrome-sans/) | Zmiany struktury oka i mózgu. VIIP rozpoznano w 2005 r., opisywany jako „NASA’s leading spaceflight-related health risk”, częstszy u mężczyzn | ostrość wzroku, objawy, fundoskopia |
| [Spaceflight-Induced Bone Changes](https://www.nasa.gov/reference/risk-of-spaceflight-induced-bone-changes/) | Kości słabną i łatwiej się łamią. Przeciwdziałanie: dieta, ćwiczenia, leki | ćwiczenia z obciążeniem, wapń, wit. D |

**Zachowanie i czynnik ludzki (5)**

| Ryzyko | Istota | Co można monitorować w aplikacji |
|---|---|---|
| [Behavioral Conditions & Psychiatric Disorders](https://www.nasa.gov/reference/risk-of-behavioral-conditions-and-psychiatric-disorders/) | Izolacja, promieniowanie i dystans wpływają na zdrowie psychiczne | nastrój, stres, ankiety |
| [Inadequate Teamwork](https://www.nasa.gov/reference/risk-of-inadequate-teamwork/) | Dobór załogi, konflikty, błędy komunikacji | jakość relacji w załodze (ankieta) |
| [Inadequate Sleep & Irregular Schedules](https://www.nasa.gov/reference/risk-from-inadequate-sleep-and-irregular-schedules/) | Chroniczny niedobór snu, obciążenie pracą, rozregulowany rytm dobowy | godziny i jakość snu, ekspozycja na światło |
| [Inadequate Systems Operations Support](https://www.nasa.gov/reference/risk-of-inadequate-systems-operations-support/) | Problemy z oprogramowaniem i pojazdem, potrzeba informacji i szkoleń | (dotyczy UX samej aplikacji) |
| [Injury from Dynamic Loads](https://www.nasa.gov/reference/risk-of-injury-from-dynamic-loads/) | Urazy podczas lądowania | checklista po lądowaniu |

**Promieniowanie (1)**

| Ryzyko | Istota | Co można monitorować w aplikacji |
|---|---|---|
| [Radiation-Induced Cancers](https://www.nasa.gov/reference/risk-of-radiation-induced-cancers/) | Ekspozycja na promieniowanie zwiększa ryzyko nowotworów | skumulowana dawka z dozymetru |

Uwaga: w badaniu *Venous Haemostasis* pojawia się jeszcze 18. ryzyko, **Risk of Venous Thromboembolism During Spaceflight** (zakrzepica żylna).

### 2.3 NASA: Ongoing HRP Research in Space
Strona zaktualizowana 2026-08-18. Badania istotne dla monitoringu zdrowia:

| Badanie | Co i czym mierzy | Ryzyka |
|---|---|---|
| [ARCHeR](https://www.nasa.gov/reference/archer/) (Artemis II) | Aktygrafia na nadgarstku (ruch, sen, ekspozycja na światło) przed, w trakcie i po misji; ankiety behawioralne | teamwork, sen, zdrowie psychiczne |
| [Immune Biomarkers](https://www.nasa.gov/reference/immune-biomarkers/) (Artemis II) | Krew przed i po misji, suche próbki śliny na bibule w trakcie; hormony stresu, wirusy (półpasiec), komórki | immunologia, mikroorganizmy |
| [Artemis II Standard Measures](https://www.nasa.gov/reference/artemis-ii-standard-measures/) | Krew, ślina i mocz (odżywienie, układ krążenia, odporność); MRI oka i mózgu; równowaga, choroba lokomocyjna, mięśnie, mikrobiom; testy po lądowaniu (wyjście z kapsuły, symulowany spacer w skafandrze). Program od 2018 r., ponad 30 astronautów | sensoryka, kości, układ krążenia |
| [Standard Measures](https://www.nasa.gov/reference/standard-measures/) (ISS) | Czujnik na nadgarstku (aktywność, światło), raporty snu, płyny ustrojowe (dieta), ślina (odporność), **testy poznawcze**, testy równowagi, **test siły całego ciała**, kał (mikrobiom) | 9 ryzyk: behawioralne, teamwork, sen, odżywianie, odporność, mikroby, sensoryka, układ krążenia, wydolność |
| [CIPHER](https://www.nasa.gov/reference/cipher/) | 14 podbadań dla misji do 1 roku: markery kostne w krwi i moczu, obrazowanie 3D kości, MRI/CT/USG serca (miażdżyca, migotanie przedsionków), badania wzroku (ISAFE), USG szyi, nóg i kręgosłupa, siła i wydolność, sen, dieta, kognicja przestrzenna, telomery, testy przedsionkowe. Pytanie badawcze: czy utrata kości i mięśni przyspiesza po 6 miesiącach | SANS, kości, wydolność |
| [Tempus Pro](https://www.nasa.gov/reference/tempus-pro/) | Komercyjne urządzenie telemedyczne: zbiera i integruje parametry życiowe, obrazowanie, diagnoza niemal w czasie rzeczywistym; scenariusz, w którym oficer medyczny załogi diagnozuje „pacjenta” | odporność, układ krążenia |
| [Venous Haemostasis](https://www.nasa.gov/reference/venous-haemostasis/) (z ESA) | MRI przed i po locie, USG żyły szyjnej, pobrania krwi, **pomiary ciśnienia krwi** przed lotem i w jego trakcie; test mankietów udowych | układ krążenia, zakrzepica żylna |
| [B-Complex](https://www.nasa.gov/reference/b-complex/) | Codzienna suplementacja witamin B przez 6 mies. przed lotem, w trakcie i 30 dni po; krew, genetyka, badania oczu (obrzęk tylnej części oka) | SANS, sensoryka |

Pozostałe pozycje (nie analizowane szczegółowo): [Brain Fluid Pressure](https://www.nasa.gov/reference/brain-fluid-pressure/), [Thigh Cuff](https://www.nasa.gov/reference/thigh-cuff/), [Zero T2](https://www.nasa.gov/reference/zero-t2/) (ćwiczenia bez bieżni), [Spinal Fluid Biomarkers](https://www.nasa.gov/reference/spinal-fluid-biomarkers/), [Simulating Manual Piloting](https://www.nasa.gov/reference/simulating-manual-piloting-for-moon-landings/), [Spacecraft Occupant Protection](https://www.nasa.gov/reference/spacecraft-occupant-protection/), [Omics Archive](https://www.nasa.gov/reference/omics-archive/), [Altered Immunity](https://www.nasa.gov/missions/station/scientists-probe-how-long-term-spaceflight-alters-immunity/), [Food Acceptability](https://www.nasa.gov/humans-in-space/how-does-spaceflight-change-food-appeal/), [Food Physiology](https://www.nasa.gov/missions/station/enhanced-diet-may-help-astronauts-adapt-to-spaceflight/), [Space Gardening](https://www.nasa.gov/humans-in-space/can-space-gardening-help-astronauts-cope-with-isolation/) (warzywa a izolacja), [Spinal Health](https://www.nasa.gov/missions/station/astronauts-spines-under-scrutiny/), [Veggie Monitoring](https://www.nasa.gov/missions/station/researchers-put-space-garden-microbes-under-the-microscope/).

### 2.4 CSA: Monitoring Radiation for Astronaut Health (2026-02-26)
- CSA przyznała firmie Bubble Technology Industries kontrakt na **5,5 mln USD** na rozwój **CANS (Canadian Active Neutron Spectrometer)**. To kompaktowy, autonomiczny przyrząd do **ciągłego** pomiaru ekspozycji na promieniowanie neutronowe.
- Promieniowanie neutronowe stanowi **ok. 30% całkowitego promieniowania na ISS** i jest *„especially harmful because it can cause serious biological damage”*.
- Poprzednikiem CANS były **detektory pęcherzykowe** (bubble detectors), których używał m.in. David Saint-Jacques. Wcześniejsze eksperymenty to [MOSFET](https://www.asc-csa.gc.ca/eng/astronauts/space-medicine/mosfet.asp), [EVARM](https://www.asc-csa.gc.ca/eng/iss/evarm.asp) i [Radi-N/Radi-N2](https://www.asc-csa.gc.ca/eng/sciences/radi-n2.asp). ISS służy jako poligon testowy od ponad 25 lat.
- Zastosowania na Ziemi: radioterapia, ochrona radiologiczna załóg lotniczych, wykrywanie zagrożeń jądrowych.
- Strona **nie podaje** dawek, limitów ani jednostek.

### 2.5 CSA: Why Do We Conduct Science Experiments in Space?
- Na ISS trwa jednocześnie średnio **ok. 200 eksperymentów**. **6 miesięcy** badań człowieka w kosmosie daje dane, których zebranie na Ziemi zajęłoby lata.
- Misje na Księżyc i Marsa oznaczają dłuższą nieważkość, więcej promieniowania, dłuższą izolację, większe opóźnienia komunikacji oraz mniejszą możliwość polegania na Ziemi w sprawie żywności, materiałów i **pomocy medycznej w nagłych wypadkach**.
- Cel: *identify, characterize, and mitigate* wpływ na zdrowie, a także znaleźć środki zaradcze i terapie.
- Skutki nieważkości przypominają **przyspieszone starzenie i siedzący tryb życia**. Kanada bada kości, serce, naczynia i mózg, co przekłada się na wiedzę o osteoporozie, chorobach sercowo-naczyniowych, cukrzycy typu 2 i problemach z równowagą.
- Powiązane: [infografika „How does space affect the human body?”](https://www.asc-csa.gc.ca/eng/multimedia/search/image/8056#longdesc), [Experiments on the Station](https://www.asc-csa.gc.ca/eng/iss/science/experiments.asp).

---

## 3. Synteza: ryzyka

Mapa „zagrożenie → ryzyko zdrowotne → wskaźnik w aplikacji”:

| Zagrożenie (hazard) | Główne ryzyka | Priorytetowe wskaźniki |
|---|---|---|
| Promieniowanie | nowotwory, uszkodzenia biologiczne (neutrony ok. 30% na ISS) | skumulowana dawka, alert przy zdarzeniach słonecznych |
| Izolacja i zamknięcie | zaburzenia behawioralne i psychiczne, praca zespołowa, sen | nastrój, stres, sen, relacje w załodze |
| Odległość od Ziemi | brak szybkiej pomocy medycznej, opóźnienia komunikacji | **autonomia**: lokalna ocena, instrukcje, decyzja „kiedy eskalować do flight surgeona” |
| Pola grawitacyjne | kości, mięśnie, wydolność, układ krążenia, SANS, układ przedsionkowy, zakrzepica | ćwiczenia, tętno, ciśnienie krwi, wzrok, zawroty głowy |
| Wrogie zamknięte środowisko | odporność, mikrobiom, hipoksja, DCS | temperatura ciała, SpO₂, objawy, parametry habitatu (CO₂, hałas, światło) |

Zagrożenia nakładają się na siebie, np. stres z izolacji osłabia odporność, a ta sprzyja reaktywacji wirusów. Aplikacja może pokazywać takie powiązania.

## 4. Synteza: metryki (wskaźniki zdrowia)

**Wskaźniki wymienione wprost w treści zadania:** ciśnienie krwi, tętno, cukier we krwi (mg/dL), temperatura ciała, dzienne godziny snu, nastrój. Dopuszczalne są też dane obrazowe, np. USG.

**Wskaźniki używane w badaniach NASA (z materiałów):**

| Kategoria | Metryka | Sposób pomiaru w kosmosie (wg źródeł) |
|---|---|---|
| Układ krążenia | HR, ciśnienie krwi, przepływ żylny | mankiet do pomiaru ciśnienia, USG (Ultrasound-2), Tempus Pro |
| Sen i rytm dobowy | czas i jakość snu, aktywność, ekspozycja na światło | aktygraf na nadgarstku, raport snu |
| Psychika | nastrój, stres, zachowanie | ankiety behawioralne |
| Kognicja | wyniki testów poznawczych i przestrzennych | testy komputerowe |
| Układ ruchu | siła całego ciała, wydolność, ćwiczenia | testy siły, log treningów |
| Kości | markery kostne (wapń w krwi i moczu) | próbki krwi i moczu |
| Wzrok (SANS) | ostrość wzroku, obrzęk tarczy nerwu wzrokowego | badania wzroku, fundoskopia, MRI |
| Układ przedsionkowy | równowaga, choroba lokomocyjna | testy ruchu głowy, oczu i ciała |
| Odporność | hormony stresu, reaktywacja wirusów | sucha ślina na bibule, krew |
| Odżywianie | status żywieniowy | krew, mocz, dziennik posiłków |
| Mikrobiom | skład mikrobiomu | próbki kału i skóry |
| Promieniowanie | dawka neutronowa i całkowita | CANS, dozymetry |

**Progi liczbowe:** żaden z 5 materiałów nie podaje progów klinicznych (zakresów HR, ciśnienia, glukozy, limitów dawek). Do kolorowania statusów potrzebne będą inne źródła, np. standardy NASA-STD-3001 albo ogólne normy kliniczne. Przykładowe orientacyjne normy dla dorosłych w spoczynku (**nie pochodzą z materiałów zadania, wymagają weryfikacji**): HR 60–100 bpm; ciśnienie krwi < 120/80 mmHg; glukoza na czczo 70–99 mg/dL; temperatura 36,1–37,2 °C; SpO₂ ≥ 95%; sen 7–9 h.

## 5. Synteza: wymagania zadania

**Obowiązkowe (rdzeń zadania):**
1. Oprogramowanie, które **zbiera wskaźniki zdrowia** astronauty dowolnym kanałem wejścia: klawiatura, mysz, obraz z kamery.
2. **Wizualne narzędzie samooceny** zdrowia w czasie misji.
3. **Wskazówki dotyczące leczenia i poprawy zdrowia**, czyli umożliwienie astronaucie oceny stanu i działania.
4. Czytelna prezentacja metryk i diagnozy. UI jest kluczowe.

**Pytania, na które rozwiązanie powinno odpowiadać** (z treści zadania):
- Które pomiary da się wykonać w kosmosie?
- Po co dane badanie?
- Jak zagrożenia lotu wpływają na wskaźniki?
- **Kiedy wynik wymaga uwagi załogi lub flight surgeonów na Ziemi** (logika eskalacji)?
- Jakie działania zapobiegają stanowi krytycznemu?

**Opcjonalne (Potential Considerations):**
- Różne środowiska: statek, stacja, łazik, baza na Księżycu lub planecie.
- Przypomnienia o pomiarach i czynnościach w rytmie misji.
- Grywalizacja zdrowych nawyków.
- Dynamiczne wykresy trendów w czasie.
- Kolory statusu wskaźników.
- Interaktywna, klikalna sylwetka człowieka z informacjami o częściach ciała, animacje.
- Proste instrukcje i objaśnienia pomiarów, wskaźników i ryzyk (nie zakładać wiedzy medycznej użytkownika).

**Wnioski projektowe z materiałów:**
- **Praca offline i autonomia** (odległość od Ziemi, opóźnienia komunikacji, misja na Marsa ok. 3 lata): ocena lokalna, a eksport i synchronizacja z Ziemią opcjonalnie.
- **Baseline i trendy przed, w trakcie i po misji**, tak jak w Standard Measures i ARCHeR. Ważniejsze są zmiany względem normy danej osoby niż pojedynczy wynik.
- **Integracja z urządzeniami** wzorowanymi na rzeczywistych: aktygraf, mankiet do ciśnienia, pulsoksymetr, glukometr, dozymetr, USG.
- **Moduły tematyczne odpowiadające ryzykom HRP**: sen, psychika, układ krążenia, kości i mięśnie, wzrok (SANS), odporność, odżywianie, promieniowanie, EVA.
- **Profile środowiska** (mikrograwitacja, 1/6 g na Księżycu, 3/8 g na Marsie) zmieniają priorytety ćwiczeń i ryzyk.
