# Brainex.fit

## Run on your LAN

On the Ubuntu host, set `BRAINEX_BIND_IP` in `.env` to its LAN IPv4 address and `BRAINEX_PORT` to an available port. From this directory, run:

```sh
docker compose up -d --build --wait
```

Open `http://<Ubuntu-LAN-IP>:<port>/` on the Mac. The current host uses `http://10.100.102.121:8088/`. Use the same URL and browser profile to keep your player identity.

Caddy serves the app and routes score requests to the internal Python API. Run the same command after editing the app to rebuild and deploy. Use `docker compose ps` to check health, `docker compose logs web` to inspect startup, and `docker compose down` to stop the stack.

## Open Brainex away from home

The optional `public` Compose profile connects the Ubuntu host to Cloudflare through an outbound tunnel. Use the Cloudflare account that manages `shaffir.org`.

1. In Cloudflare Zero Trust, add a **self-hosted Access application** for `brainex.shaffir.org`, covering all paths. Enable **One-time PIN** as a login method. Give the application one **Allow** policy with **Include → Emails** set to your exact email address. Save the application before publishing the route.
2. Under **Networks → Connectors → Cloudflare Tunnels**, create a **Cloudflared** tunnel named `brainex`. Add a **Published application** route for `brainex.shaffir.org` with service type **HTTP** and URL `web:8080`. Cloudflare creates the DNS record. The connector reaches Caddy by its Docker service name.
3. In the tunnel's Docker setup instructions, copy only the value after `--token`. On Ubuntu, run the following in Bash from the repository directory. Paste the token at the hidden prompt.

   ```bash
   install -d -m 700 ~/.config/brainex
   (umask 077; read -rsp 'Tunnel token: ' brainex_token && printf '%s' "$brainex_token" > ~/.config/brainex/tunnel-token)
   echo
   docker compose --profile public up -d --wait
   ```

   The connector runs as UID 1000 on this host. For a different Linux user, set `BRAINEX_TUNNEL_UID` in `.env` to the output of `id -u`.
4. Open `https://brainex.shaffir.org` in a private browser window. The app and `/api/health` should both require sign-in. Enter the allowed email and its one-time code to reach the training room.

**Keep your current dashboard.** Brainex stores its player key per browser origin. On your Mac, use the browser's developer tools to copy the `brainex.player` value from Local Storage at the LAN address. After signing in at the public address, replace its `brainex.player` value with the copy and reload before playing. Treat this key as private.

## Results and daily training

SQLite stores results in `/data/brainex.sqlite3` in the API container, backed by the Compose `results` volume. Normal rebuilds and restarts preserve it. Removing the volume deletes the scores. The browser retains an anonymous player key and temporarily queues unconfirmed saves. Clearing site data loses the link to that player. Visiting with the same browser profile at the original address imports older scores automatically.

Choose a daily goal of 10, 20 (default) or 30 minutes. The browser remembers your choice. Each completed daily game saves active scored time for that local calendar day. Warm-ups, feedback screens, pauses and time away from the tab are excluded. Self-paced games pause after a minute without input. Finish the current game when the goal is reached. You can raise the goal or resume later that day without losing saved time. The rotation covers all 24 games before repeating. Games started separately from the library count toward dashboard statistics only.

### Dashboard comparisons

The timeline uses up to the most recent 60 sessions of the selected game and scoring format. Memory Postcards also matches recall mode. Chart points combine sessions from the same local date; both plots share the date axis. Accuracy pools correct answers and attempts at the selected level. Reaction time uses the median of correct-response session medians. The difficulty plot averages the levels of all scored attempts. The latest session delta and the longer-term direction are separate.

The direction compares the most recent three measured practice days with the preceding three. Each three-day window needs ten measured answers for accuracy or speed. These are descriptive display rules, not a validated test of cognitive change. Older fixed-format sessions have no difficulty readings.

**Written animal fluency benchmark.** On the dashboard, choose the male reference age band, follow the 60-second pen-and-paper instructions in English, and enter the number of distinct valid animal names. The reference matches the reported Whitehall II task, timing, and response modality. Supplementary Table A gives 17.14 names (SD 3.80, n=1,246) for men aged 50–54 and 16.39 (SD 3.93, n=852) for ages 55–59. The graphic shows the self-count, published mean, and mean ± one SD on one count axis. No percentile is inferred. Self-scoring, repeat practice, and differences from this UK occupational sample limit interpretation. SQLite stores each completed count and chosen band separately from game scores, and the dashboard displays the latest. [Study methods](https://doi.org/10.1136/bmj.d7622) · [Supplementary Table A (ZIP)](https://www.ebi.ac.uk/europepmc/webservices/rest/PMC3281313/supplementaryFiles)

### Adaptive practice and evidence for men in their fifties

- **What the training trial tested.** The Iowa Healthy and Active Minds Study randomized 681 adults. The 50–64 follow-up sample included 413 adults, mean age 57.2, of whom 68.6% were women. Its visual-speed program advanced after sustained 75% success, shortening exposure and adding distractors. Training groups improved on the primary Useful Field of View outcome versus crosswords at one year. The trial evaluated a training package and did not estimate an optimal staircase for men aged 50–59. [Wolinsky et al., 2013, intervention and Table 1](https://doi.org/10.1371/journal.pone.0061624)
- **What the male cohort measured.** Whitehall II analyzed 5,198 men and 2,192 women. Its five-year age bands include men aged 50–54 and 55–59. Both male groups showed average ten-year declines in reasoning and memory on the study instruments. Supplementary Table A reports baseline means for male complete cases: ages 50–54 (n=1,246), 7.14 words recalled out of 20 and 50.10 on the AH4-I out of 65; ages 55–59 (n=852), 6.81 and 48.21 respectively. These cross-sectional differences describe different people. The ten-year findings come from the longitudinal analysis. Brainex uses different stimuli, exposure, response methods, and scoring. Converting a Brainex result to a percentile for men in their fifties would require matched norms or a validated linking study. [Singh-Manoux et al., 2012, methods and figure](https://doi.org/10.1136/bmj.d7622) · [Supplementary Table A (ZIP)](https://www.ebi.ac.uk/europepmc/webservices/rest/PMC3281313/supplementaryFiles)
- **Evidence limits.** A Cochrane review of longer computerized interventions for healthy adults in midlife (40–65) found one eligible trial and low-quality evidence. Benefits to overall cognition remain uncertain. [Gates et al., 2019](https://doi.org/10.1002/14651858.CD012278.pub2)
- **How Brainex adapts.** Twenty-two games use a bounded four-level staircase: two consecutive correct scored answers raise the next trial by one level, and one miss lowers it by one. Warm-ups are excluded. The two-correct/one-miss rule comes from transformed up-down procedures, originally used to estimate sensory thresholds. The four levels and task parameters are Brainex design choices. There is no validated success-rate target for these games or this demographic. [Levitt, 1971](https://doi.org/10.1121/1.1912375)
- **What changes.** Gallery Shift changes wall size. Route Recall and Reverse Span change sequence length. Signal Switch adds flankers. Choice Flash adds response alternatives and then distractors. Shape Turn changes alignment and shape complexity. Pattern Step rotates through 15 rule families, from counting and scaling to interleaved sequences, changing differences, and recurrences. It offers two answers at level 1, three at level 2, and four at levels 3 and 4. Pattern Step trends also match generator version. Sum Theory changes operand ranges, and Word Sort adds alternatives and an exclusion rule.
- **Beacon Watch.** Each half of the stream contains six stars among 30 symbols. Two hits raise the pace. A missed star or false alarm lowers it. The dashboard tracks the percentage of stars detected and the percentage of other shapes that drew a response at each level.
- **Clue Chain.** Each of ten puzzles asks which statement follows from a set of ordering clues. Higher levels require linking up to five clues and choosing among more alternatives.
- **Memory Postcards.** A deck keeps its original associations through delayed recall. New decks range from three to six pairs. At least 75% correct raises the level for the next new deck; below 50% lowers it. Otherwise the level holds. Each game resumes its saved level after a completed scored session.

## Game formats and research

The original five rounds were a prototype setting. These games report performance within a session. Population norms, cognitive ability estimates, and an optimal training dose would require separate validation with Brainex players. Two unscored warm-ups let players learn the controls.

- **Gallery Shift** uses a self-paced visual change-detection task. Luck and Vogel studied how people retain visual objects across a brief delay. Twelve scored walls provide repeated observations at the current challenge level. Study time is player-controlled, so the result measures accuracy under those conditions. [Luck & Vogel, 1997](https://doi.org/10.1038/36846)
- **Signal Switch** combines distracting flankers with changing response rules. Its 24 trials cover each combination of three rules, four center directions, and two distractor conditions once, while flanker count varies with performance. The result shows accuracy and the median response time among correct scored answers. The timing includes device and input latency. [Eriksen & Eriksen, 1974](https://doi.org/10.3758/BF03203267) · [Rogers & Monsell, 1995](https://doi.org/10.1037/0096-3445.124.2.207)
- **Sum Theory** extends numerical magnitude comparison to pairs of arithmetic expressions. One minute gives each session the same time budget. Read correct answers per minute alongside accuracy to distinguish speed from guessing. The minute and the session lengths above are Brainex design choices. [Moyer & Landauer, 1967](https://doi.org/10.1038/2151519a0)

## Choosing a practice schedule in your fifties

Start with one session on three nonconsecutive days a week. Choose a duration that suits your routine. The cited trials did not establish an optimal number of games per sitting, a benefit from a second daily sitting, or a male-specific dose. The games are short and self-paced. Completing them does not reproduce a trial’s exposure time.

An online randomized trial included 6,742 adults over 50. Its six-month reasoning and general training packages improved reasoning and verbal learning. The everyday-function outcome was assessed in the over-60 subgroup. A Cochrane review focused on healthy adults aged 40–65 rated this evidence low quality because many participants dropped out and found insufficient evidence for preserving overall cognition in midlife. A meta-analysis of 52 older-adult trials found a small average effect, particularly for processing speed; the subgroups training more than three times per week or training unsupervised at home did not show a clear benefit. The frequency comparison was across studies. Neither study tested Brainex. [Corbett et al.](https://doi.org/10.1016/j.jamda.2015.06.014) · [Cochrane midlife review](https://doi.org/10.1002/14651858.CD012278.pub2) · [Lampit et al.](https://doi.org/10.1371/journal.pmed.1001756)

- **Reverse Span** practices holding digits briefly and manipulating their order. **Route Recall** practices remembering a short sequence in its original order.
- **Memory Postcards** tests location–object associations immediately, then again without restudy when you return after at least 24 hours. Wrong answers reveal the object. Immediate and delayed results are labeled separately. The 24-hour threshold is a game-design choice. Spacing studies show that the most effective gap depends on how long you want to retain the material. [Cepeda et al.](https://doi.org/10.1111/j.1467-9280.2008.02209.x)
- **Choice Flash** measures left/right decisions after an unpredictable signal. Read median correct-response time alongside accuracy and use the same device and controls for comparisons. **Pattern Step** and **Shape Turn** exercise different kinds of reasoning. The ACTIVE trial found lasting effects on the specific reasoning and processing-speed abilities it trained in older adults (average age 74). Its speed intervention was different from Choice Flash. [Rebok et al.](https://doi.org/10.1111/jgs.12607)
