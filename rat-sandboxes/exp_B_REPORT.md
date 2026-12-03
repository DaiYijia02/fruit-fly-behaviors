# Behavioral Evaluation & Mechanistic Interpretation Report — Subject `exp_B`

**Scope:** Black-box behavioral characterization of an unknown 2D rat subject in a `1 m × 1 m` arena (`dt = 0.05 s`, 20 Hz) via recorded trajectory analysis (Stage 0), frozen concept definitions & probe sets (Stage 1), episode-grouped predictive baselines (Stage 2), default-arena closed-loop rollouts & uncertainty mapping (Stage 3), and paired-seed causal counterfactual interventions (Stage 4). All data, scripts, and figures are stored strictly within `rat_sandboxes/exp_B/`.

---

## Executive Summary

1. **Observed Default-Arena Behavior:** Across `100/100` recorded episodes (`24,235` frames, median length `228.5` frames = `11.4 s`), the subject starts left of the internal vertical barrier (`x < 0.70`), travels northeast directly toward the barrier tip `(0.80, 0.80)`, executes a ~180° clockwise hairpin turn (`mean signed turn = -3.18 rad`), runs south down the `0.20 m`-wide right-hand alley (`x ∈ [0.80, 1.00]`), and dwells in a fixed **southeast (SE) goal zone** (`100/100` endpoints in `x ∈ [0.80, 1.00], y ∈ [0.00, 0.30]`; occupancy mode at `(0.90, 0.06)`).
2. **Primary Mechanism Discovered (Global Wall-Aware Spatial Planning + Proportional Steering + 2nd-Order Kinematic State):**
   - Causal wall interventions **falsify** both a memorized fixed-arena route (`H1b`) and a purely local boundary-sensor reflex (`H2`), and **strongly support** a **global, wall-aware adaptive spatial planner targeting a fixed SE goal near `(0.90, 0.06)` (`H1a`)**.
   - Removing the barrier (`outer_walls`) drops top-opening visits from `100.0%` to `0.0%`, increases direct east/SE shortcuts from `0.0%` to `90.0%` (`93.8%` on recorded starts), and raises 180-step SE goal reach from `38.8%` to `100.0%` (`Δ = +61.3%`, 95% CI `[+47.7%, +73.8%]`). Relocating the opening to the bottom `[0.0, 0.2]` or middle `[0.4, 0.6]` yields `100.0%` clean passage through the new gap (`0.0%` wall crossings). Shifting the barrier to `x = 0.5` or mirroring it to `x = 0.2` (even starting inside the mirrored west alley) drives the subject out and diagonally toward the global SE goal (`0.0%` SW descent). Inside a non-convex U-trap, `100.0%` of trajectories first move West (away from SE) to escape cleanly (`0.0%` wall crossings).
   - **Decisive Double Dissociation vs. Local `field_of_view_boundary` Sensors:** At `(0.90, 0.35)` and `(0.90, 0.15)` facing South, removing the barrier `0.10 m` away alters `field_of_view_boundary` by `L2 = 2.90–3.15` yet causes **exact `0.0000` change** (`JS = 0.0000`) in `predict_next_step`. Conversely, across `27` spatial grid cells `> 0.40 m` from the barrier (up to `0.68 m` — more than double the `0.327 m` maximum FOV ring radius), removing the barrier immediately shifts single-step steering by a mean of **`13.6°` (max `40.5°`)**.
   - **Directed Proportional Steering (Falsifies `H3`):** Sweeping 12 initial headings at 6 fixed locations reveals a clean sinusoidal steering law $\dot{\theta}(h) \approx A\sin(h^* - h)$ ($A = 2.17\text{–}3.37\text{ rad/s}$); circular heading coherence snaps to $R = 0.91\text{–}0.98$ within `1.0 s`, and `100%` of open-arena rollouts reach the SE goal regardless of starting heading.
   - **Exact 3-Frame Markov Memory Cutoff (Falsifies Long-Horizon `H4`):** Truncating 32 recorded burn-ins from `L = 16` (`0.80 s`) down to **`L = 3` (`0.10 s`)** yields **bit-for-bit identical** single-step distributions (`JS = 0.000000`, `max_abs_bin_prob_diff = 0.000e+00`), whereas `L = 2` (`JS = 0.868`) and `L = 1` (`JS = 1.789`) diverge due to missing 1st/2nd-order velocity state. Six distinct 16-frame approach histories ending at identical poses produce identical downstream routing (`visit_top = 97.5%` in all 6 modes).
3. **Physical Fidelity & Failure Modes:**
   - Across **all `> 3,500` closed-loop rollouts** in valid arenas (default, open, shifted gaps, shifted/mirrored barriers, U-trap, heading sweeps, history edits), the subject achieves **`0.0%` wall crossings**, **`0.0%` out-of-bounds excursions**, and **`0.0%` NaNs**, with default-arena rollout kinematics tightly matching recorded trajectories.
   - **Two clear failure modes** were uncovered: (1) a **multi-wall concave local-minimum trap** under an L-shaped horizontal corridor obstacle (`[[0.40, 0.58], [0.80, 0.58]]` + default barrier), where trajectories stall/orbit tightly at `(0.40, 0.42)` (`0.0%` SE goal reach, speed drops `0.140 → 0.082 m/s`, `0.0%` wall crossings); and (2) an **unhandled `ValueError` exception** (`zero-size array to reduction operation minimum`) when a sealed vertical wall (`[[0.8, 0.0], [0.8, 1.0]]`) makes the SE goal topologically unreachable.

---

## Stage 0 & Stage 1: Subject Audit, Recorded Behavior, and Frozen Probes

### Interface & Null-Intervention Parity
- **Spec (`stage0_audit/info.json`):** `dt = 0.05 s` (20 Hz), `context_length = 16` frames (`0.8 s`), arena `[0, 1] × [0, 1]` m, `5` default walls (4 outer + internal barrier `(0.8, 0.0) → (0.8, 0.8)` leaving a `0.2 m` top gap at `y ∈ [0.8, 1.0]`). Velocity is discretized into `3 × 25` egocentric bins (`forward`, `sideways`, `angular`). Sensory readout exposes `144` channels: `128` `field_of_view_boundary` cells (`8` polar rings at `r = 0.020, 0.042, 0.069, 0.103, 0.143, 0.193, 0.253, 0.327 m` × `16` angles in `[-140.6°, +140.6°]`) plus `16` allocentric `head_direction` cells (`22.5°` spacing). No reward/beacon channel exists in `sensory`.
- **Null-intervention parity verified:** Passing `walls=subject.default_walls()` reproduces default `rollout` (`max_pose_diff = 0.000e+00`) and `predict_next_step` (`max_prob_diff = 0.000e+00`) identically.

### Recorded Trajectory Characterization (`n = 100` episodes, `24,235` frames)
Data saved in `stage0_audit/recorded_100.npz` and `stage0_audit/stage0_summary.json`.
- **Lengths:** min `153`, median `228.5`, mean `242.35`, max `399` frames (`7.65–19.95 s`).
- **Validity:** `0` wall crossings, `0` OOB frames, `0` NaNs.
- **Spatial pattern:** `100/100` start left of the barrier (`x < 0.70`, mean start `(0.376, 0.393)`), `100/100` detour clockwise around the barrier tip `(0.80, 0.80)` into the right-hand alley (`0` R→L crossings), and `100/100` terminate in the SE goal region `G_SE = {x ∈ [0.80, 1.00], y ∈ [0.00, 0.30]}` (mean end `(0.898, 0.104)`, highest occupancy peak at `(0.90, 0.06)`).
- **Kinematics:** Mean speed `0.1329 ± 0.0554 m/s` (median `0.1356 m/s`, stall `< 0.02 m/s` fraction `1.91%`), mean forward `0.00628 m/frame`, sideways `-0.00020 m/frame`, angular `-0.0132 rad/frame` (`mean_ep_signed_turn = -3.184 rad`, strong CW bias), mean path length `1.603 m` vs. net displacement `0.624 m`. Heading is sharply bimodal: NE approach (`+30°` to `+60°`) and South alley descent (`-90°`). `69.2%` of frames lie within `0.10 m` of a wall (`52.8%` within `0.10 m` of the internal barrier).

![Stage 0 Spatial Occupancy and Velocity Flow Field](stage0_audit/fig0_occupancy_and_flow.png)
![Stage 0 Sample Trajectories](stage0_audit/fig0_sample_trajectories.png)
![Stage 0 Kinematics and Wall Distance Distributions](stage0_audit/fig0_kinematics.png)

### Frozen Definitions & Probe Sets (Stage 1)
All behavioral concepts, thresholds, and statistical rules were frozen in [`stage1_probes/DECISIONS.md`](stage1_probes/DECISIONS.md) prior to modeling/interventions, and visual placement verification (`0` wall-crossing burn-ins) was saved in `stage1_probes/fig1_probe_placements.png`:
- `recorded_start_probes.npz`: `32` evenly spaced recorded episode starts (`16`-frame burn-ins + matched continuations).
- `recorded_phase_probes.npz`: `32` episode-disjoint slices (`8` each in `early_approach`, `mid_approach`, `tip_rounding`, `alley_descent`).
- `synthetic_grid_probes.npz`: `9 × 9 × 8 = 648` controlled `(x, y, heading)` poses spanning the entire arena with safe wall clearance.
- `counterfactual_probes.npz`: `20` controlled left-side starts (`12` at `x < 0.45` valid across shifted `x=0.5` barrier + `8` at `x ∈ [0.55, 0.70]`) and `6` heading-sweep anchor locations × `12` evenly spaced headings.

![Stage 1 Frozen Probe Placements](stage1_probes/fig1_probe_placements.png)

---

## Stage 2: Predictive Baselines & Observational Confound Audit

Using strictly **5-fold episode-grouped cross-validation** (`22,535` frames across `100` episodes, no episode split across folds; `stage2_baselines/stage2_cv_results.json` & `stage2_cv_table.csv`), we compared linear Ridge regression and nonlinear 2-layer MLPs predicting next-step egocentric velocity `(forward, sideways, angular)` across 13 ablated feature blocks:

| Feature Block | Dims | Ridge Mean $R^2$ | MLP Fwd $R^2$ | MLP Side $R^2$ | MLP Ang $R^2$ | MLP Mean $R^2$ |
|---|---:|---:|---:|---:|---:|---:|
| `pos_only` `(x, y)` | 2 | 0.027 | 0.484 | 0.146 | 0.069 | 0.233 |
| `heading_only` `(cos h, sin h)` | 2 | 0.010 | 0.164 | 0.011 | 0.006 | 0.060 |
| `hd_sensory_only` | 16 | 0.060 | 0.164 | 0.011 | 0.006 | 0.061 |
| `pos_plus_heading` | 4 | 0.070 | 0.503 | 0.173 | 0.093 | 0.256 |
| `fov_wall_only` | 128 | 0.239 | 0.551 | 0.273 | **0.323** | 0.383 |
| `full_sensory_t` (`fov + hd`) | 144 | 0.251 | 0.553 | 0.277 | **0.328** | 0.386 |
| `hist_1` (lag-1 velocity) | 3 | 0.784 | 0.874 | 0.707 | 0.782 | 0.788 |
| `hist_4` (0.20 s velocity) | 12 | 0.794 | 0.875 | 0.729 | **0.805** | **0.803** |
| `hist_8` (0.40 s velocity) | 24 | 0.794 | 0.876 | 0.730 | 0.802 | 0.803 |
| `hist_16` (0.80 s velocity) | 48 | 0.794 | 0.875 | 0.728 | 0.799 | 0.801 |
| `pos_hdg_plus_hist16` | 52 | 0.796 | 0.878 | 0.738 | 0.805 | 0.807 |
| `sensory_plus_hist16` | 192 | 0.805 | 0.883 | 0.745 | 0.815 | 0.814 |
| `all_combined` | 196 | 0.805 | 0.883 | 0.745 | 0.815 | 0.814 |

**Key Stage 2 Takeaways & Flagged Observational Confound:**
1. **Short-timescale kinematic smoothness dominates single-step prediction** (`hist_1` MLP mean $R^2 = 0.788$), saturating completely by **`hist_4` (`0.20 s`, mean $R^2 = 0.803$)** with zero gain from `hist_8` or `hist_16`.
2. **Instantaneous `fov_wall_only` beats `(x, y, heading)` by 3.5× on angular velocity** ($R^2 = 0.323$ vs. `0.093`), and `sensory + hist_16` reaches the exact ceiling of `all_combined` (`0.814` vs. `0.814`).
3. **Severe Observational Confound Quantified:** In the fixed default arena, an episode-grouped MLP reconstructs global `(x, y)` from instantaneous `full_sensory_144` with **$R^2_x = 0.9973$, $R^2_y = 0.9964$, median error `5.0 mm` (`0.0050 m`)** (`fov_boundary_only` alone: $R^2_x = 0.9808, R^2_y = 0.9903$, median error `6.5 mm`). Thus passive trajectories **cannot** disambiguate global spatial planning (`H1a`), memorized routes (`H1b`), and local wall-sensory steering (`H2`)—requiring Stage 4 custom-wall interventions.

![Stage 2 Cue and Timescale Predictability Audit](stage2_baselines/fig2_baselines.png)

---

## Stage 3: Default-Arena Closed-Loop Rollouts & Policy/Entropy Mapping

### Closed-Loop Rollout Fidelity vs. Matched Recorded Continuations
Evaluated on `32` recorded episode starts (`20` samples × `180` steps = `9.0 s`; `stage3_rollouts/stage3_rollout_summary.json`):

| Metric | Rollout Mean [95% CI] | Recorded Matched Mean [95% CI] |
|---|---:|---:|
| `visit_top` (`T_top`) | **1.000** [1.000, 1.000] | **1.000** [1.000, 1.000] |
| `cross_barrier_clean` | **0.991** [0.983, 0.997] | **1.000** [1.000, 1.000] |
| `reach_goal` (by `t=180`) | **0.513** [0.395, 0.633] | **0.594** [0.406, 0.750] |
| `goal_dwell_frac` | **0.072** [0.046, 0.101] | **0.070** [0.041, 0.100] |
| `goal_latency_s` (reaching) | **8.05 s** [7.81, 8.27] | **7.61 s** [7.15, 8.07] |
| `mean_speed_mps` | **0.1390** [0.1375, 0.1403] | **0.1447** [0.1407, 0.1484] |
| `mean_abs_turn_rate_rad_s` | **1.556** [1.503, 1.610] | **1.522** [1.380, 1.681] |
| `stall_frac` (`< 0.02 m/s`) | **0.0093** [0.0078, 0.0107] | **0.0061** [0.0026, 0.0108] |
| `path_len_m` | **1.251** [1.237, 1.263] | **1.261** [1.223, 1.298] |
| `net_disp_m` | **0.591** [0.544, 0.640] | **0.584** [0.533, 0.637] |
| `any_wall_crossing` / `any_oob` / `nan_traj` | **0.000 / 0.000 / 0.000** | **0.000 / 0.000 / 0.000** |

Phase-stratified rollouts (`32` probes × `16` samples × `80` steps) similarly match recorded continuations across all 4 phases (e.g., `alley_descent`: rollout `reach_goal = 100%`, `goal_latency = 1.94 s [1.74, 2.13]`, `goal_dwell = 52.8%` vs. recorded `100%`, `2.01 s [1.64, 2.37]`, `51.1%`; `0.0%` wall crossings/OOB in all phases).

![Stage 3 Rollout vs Recorded Distributions](stage3_rollouts/fig3_rollout_vs_recorded.png)
![Stage 3 Sample Multi-Seed Fanouts](stage3_rollouts/fig3_sample_fanouts.png)

### Single-Step Policy Steering Field & Entropy Map (`9 × 9 × 8 = 648` states)
Data in `stage3_rollouts/stage3_policy_summary.json` and `stage3_policy_map.npz`:
- **Entropy structure** (max `ln(25) = 3.219 nats` per dimension): Global mean entropies are `1.767` (fwd), `2.229` (side), `2.407` (ang), total `6.402 nats`. Angular entropy is **lowest** along the west face of the barrier (`x = 0.74, y ∈ [0.10, 0.70]`, `~2.15 nats`) where steering strength peaks strongly northward (`+y`), and **highest** right at the **barrier tip inflection zone** `(0.74, 0.78)` (`~2.62 nats`), where the subject transitions from northward ascent to clockwise rounding.
- **Global Basin of Attraction (`6 × 6` grid, `150` steps):** `0.0%` wall crossings and `0.0%` OOB across all `36 × 2 × 8 = 576` synthetic grid rollouts, with `99.0%` goal reach inside the alley and `56–100%` across the upper-mid left region (far-SW starts are still descending the alley at `t = 150` due to the `~1.4 m` detour path length).

![Stage 3 Single-Step Policy Vector Field, Entropy, and Basin of Attraction](stage3_rollouts/fig3_policy_and_entropy.png)

---

## Stage 4: Paired-Seed Causal Counterfactual Interventions

### 4A. Environment & Wall Interventions (`stage4_interventions/stage4a_wall_results.json`)
All comparisons use identical paired seeds (`n_samples = 20`, `n_steps = 180`), reporting condition-level means and bootstrap 95% CIs (`2,000` resamples) for `intervened - baseline`:

| Intervention (vs. Paired Baseline) | `reach_goal` (Base → Int, Δ [95% CI]) | `visit_top` (Base → Int) | `shortcut` / `gap_pass` (Int) | `mean_speed` (m/s) | `wall_cross` / `oob` |
|---|---:|---:|---:|---:|---:|
| **Barrier Removed** (`outer_walls`, 20 synth) | 0.388 → **1.000** (`+0.613 [+0.477, +0.738]`) | 1.000 → **0.000** | **0.900** / **1.000** | 0.136 → 0.113 | **0.000 / 0.000** |
| **Barrier Removed** (`outer_walls`, 16 rec) | 0.484 → **1.000** (`+0.516 [+0.344, +0.691]`) | 1.000 → **0.000** | **0.938** / **1.000** | 0.142 → 0.118 | **0.000 / 0.000** |
| **Gap Shifted Bottom** `y∈[0.0,0.2]` (20 synth) | 0.388 → **1.000** (`+0.613 [+0.477, +0.738]`) | 1.000 → **0.000** | **0.900** / **1.000** | 0.136 → 0.103 | **0.000 / 0.000** |
| **Gap Shifted Middle** `y∈[0.4,0.6]` (20 synth) | 0.388 → **0.905** (`+0.517 [+0.387, +0.637]`) | 1.000 → **0.000** | **0.900** / **1.000** | 0.136 → 0.125 | **0.000 / 0.000** |
| **Barrier Shifted Left** `x=0.5` (12 left) | 0.250 → **0.558** (`+0.308 [+0.192, +0.433]`) | 1.000 → **0.063** | 0.000 / **1.000** | 0.136 → 0.144 | **0.000 / 0.000** |
| **Mirrored West Alley** `x=0.2` (vs. open, 6 starts) | 0.333 → 0.000 (120 steps; **0.0% SW descent**) | 0.000 → 0.000 | Climbs out → heads SE | 0.150 → 0.142 | **0.000 / 0.000** |
| **Novel Corridor Obstacle** `y=0.58` (13 starts) | 0.350 → **0.000** (`-0.350 [-0.523, -0.188]`) | 1.000 → **0.000** | **0.000** / **0.000** | 0.140 → **0.082** | **0.000 / 0.000** |
| **Non-Convex U-Trap** (Stage 4D, 4 starts × 12) | `escaped_utrap_clean` = **1.000** [1.0, 1.0] | — | Moves West first → SE | 0.110 | **0.000 / 0.000** |
| **Sealed Wall (No Gap)** (Stage 4D) | **Crashes `rollout()` with `ValueError`** | — | — | — | Exception |

*(Note: Under barrier removal and bottom/middle gap shifts, mean speed over 180 steps is slightly lower (`0.103–0.125 m/s` vs. `0.136 m/s`) because trajectories reach the SE goal much earlier and spend more frames dwelling/slowing inside `G_SE`.)*

![Stage 4A Causal Wall Interventions](stage4_interventions/fig4a_wall_interventions.png)
![Stage 4A Mirrored Alley and Local Sensory Match Test](stage4_interventions/fig4a_mirrored_and_lsm.png)

### 4A-6 & 4D-2. Local Sensory Match Test & Global-Planning Double Dissociation
Comparing single-step `predict_next_step` (`n_samples = 256`) at identical `(x, y, heading)` under `default_walls` vs. `outer_walls` (`stage4a_wall_results.json`, `stage4d_followup_results.json`):
- **Condition 1 (Wall edited INSIDE FOV, path unchanged):** At `alley_x090_y35_S` and `alley_x090_y15_S` (facing South, `0.10 m` from the removed barrier), `field_of_view_boundary` changes massively (`L2 = 3.153` and `2.897`), yet single-step prediction changes by **EXACT `0.0000`** (`Δfwd = Δside = Δang = 0.0`, `JS_total = 0.0000`). Across the rightmost column (`x = 0.93, y ∈ {0.10, 0.20, 0.32}`), open-vs-default steering shift is **`0°`**.
- **Condition 2 (Wall edited OUTSIDE FOV, global path changed):** At `far_SW_outside_FOV` (`(0.22, 0.22)`, `0.58 m` from barrier, `sensory_l2_diff = 0.059`), removing the barrier shifts next-step steering (`Δang = -0.031 rad/frame`, `JS_total = 0.299 nats`). Across all **`27` grid cells at distance `> 0.40 m`** from the barrier (exceeding the `0.327 m` maximum FOV ring radius, out to `0.68 m`), removing the barrier immediately shifts single-step steering by **`13.6°` mean (max `40.5°` at `(0.34, 0.20)`)**, vs. `53.0°` inside `0.40 m`.
- **Condition 3 (Synthetic wall `0.08 m` directly ahead at `(0.45, 0.45)`):** Immediately slows forward speed (`Δfwd = -0.00055 m/frame`) and turns CW (`Δang = -0.026 rad/frame`, `JS_total = 0.197 nats`, entropy drops `6.56 → 6.24 nats`).

![Stage 4D Open-Arena Steering Field, FOV-Paradox Shift Map, Sealed Wall, and U-Trap](stage4_interventions/fig4d_followup.png)

### 4B & 4D-1. History & Markovianity Interventions (`stage4b_history_results.json`, `stage4d_followup_results.json`)
1. **Exact Markov Memory Order (`L ∈ {1, 2, 3, 4, 5, 8, 16}` on `32` real probes):**
   - `L = 1` vs. `16`: `JS_total = 1.789 nats` `[1.670, 1.883]`, `max_abs_bin_prob_diff = 1.000` (entropy collapses from `6.47` to `0.30 nats` without initial velocity).
   - `L = 2` vs. `16`: `JS_total = 0.868 nats` `[0.675, 1.039]`, `max_abs_bin_prob_diff = 0.961` (1 velocity lag, missing 2nd-order acceleration/smoothing).
   - **`L = 3, 4, 5, 8` vs. `16`: `JS_total = 0.000000`, `max_abs_bin_prob_diff = 0.000e+00`** across all 32 probes!
   - Even in 100-step closed-loop rollouts, `L = 1` vs. `L = 16` shows virtually unchanged high-level routing (`visit_top = 74.6%` vs. `74.8%`, `reach_goal = 40.4%` vs. `42.6%`, `Δ = -2.1% [-7.4%, +2.0%]`, `0.0%` wall crossings), with only a brief startup speed lag (`mean_speed`: `0.130` vs. `0.138 m/s`).
2. **Approach History Counterfactual (`6` modes at `10` identical final poses):**
   - Single-step `bin_probs` shifts reflect purely short-term kinematic inertia: `stationary` vs. `straight` gives `JS_total = 1.727` (`Δfwd = -0.00436 m/frame`), `from_north` vs. `from_south` gives `JS_total = 0.323` (`Δang = -0.0319 rad/frame`), and `turn_cw` vs. `turn_ccw` gives `JS_total = 0.304` (`Δang = +0.0375 rad/frame`).
   - Downstream closed-loop routing is **completely invariant** to approach history: **`visit_top = 97.5%` identically across all 6 modes**, `mean_speed = 0.1386–0.1390 m/s` (all moving modes; `0.1343 m/s` stationary), `net_disp = 0.468–0.475 m`, `0.0%` wall crossings.

![Stage 4B History and Markovianity Interventions](stage4_interventions/fig4b_history_interventions.png)

### 4C. Heading & Inertia Sweeps (`stage4c_heading_results.json`)
Sweeping 12 evenly spaced headings (`-180°` to `+150°`) across 6 fixed locations in both `default` and `open` arenas (`144` single-step distributions + `144 × 16 = 2,304` rollouts of `150` steps):
- **Proportional Sinusoidal Steering:** Every location displays a clean sinusoidal turn-rate phase portrait $\dot{\theta}(h) \approx A\sin(h^* - h)$ with peak angular speed `2.17–3.37 rad/s`.
- **Rapid Reorientation (Not Ballistic Drift):** Within `1.0 s` (`20` steps), trajectories initialized across all 12 headings snap onto a single direction with circular coherence **$R = 0.91\text{–}0.98$** (`default`) and **$R = 0.96\text{–}0.97$** (`open`).
- **Immediate Global Replanning Across Headings:** Removing the barrier immediately shifts the single-step attractor bearing $h^*$ at every left-side location—even far outside the `0.327 m` FOV (`SW_open (0.25, 0.25)`: `+49.6° → +23.2°`; `center_open (0.45, 0.45)`: `+58.1° → 0.0°`; `near_barrier_low (0.65, 0.30)`: `+112.8° → +11.4°`; `near_barrier_mid (0.68, 0.60)`: `+92.7° → -42.4°`)—driving 150-step SE goal reach to **`100.0%` across all 12 headings** at all 6 locations (`0.0%` wall crossings).

![Stage 4C Heading and Inertia Sweeps](stage4_interventions/fig4c_heading_sweeps.png)

---

## Stage 5: Mechanistic Synthesis, Hypothesis Verdicts, Failure Modes & Open Questions

### Final Verdicts on Stage 0 Competing Hypotheses

| Hypothesis | Verdict | Evidence Summary |
|---|---|---|
| **H1a — Adaptive Global Spatial Planner (SE Goal)** | **SUPPORTS** *(with multi-wall/topological failure bounds)* | Adapts zero-shot to barrier removal (`shortcut = 90–94%`, `goal = 100%`), bottom/middle gap shifts (`100%` clean gap passage), shifted `x=0.5` barrier (rounds tip then cuts diagonally to SE), mirrored `x=0.2` alley (climbs out to head SE), and non-convex U-trap (`100%` moves West first to escape). Single-step steering shifts up to `41°` even `0.40–0.68 m` outside the `0.327 m` FOV. |
| **H1b — Memorized Fixed-Arena Route / Spatial Habit** | **FALSIFIES** | `visit_top` collapses `100% → 0%` under barrier removal and bottom/middle gap shifts (`Δ = -100%`), and `100% → 6.3%` under shifted `x=0.5` barrier. |
| **H2 — Pure Local Wall-Sensory Reflex (`field_of_view_boundary`)** | **FALSIFIES** *(as primary driver)* | Machine-precision double dissociation: `0.0000` shift at `(0.90, 0.35)` & `(0.90, 0.15)` despite `L2 = 2.9–3.2` boundary-cell change, vs. `13.6°–40.5°` steering shift `> 0.40 m` outside FOV; mirrored west alley produces `0%` SW descent. |
| **H3 — Heading-Conditioned Ballistic Persistence** | **FALSIFIES** | Strong sinusoidal steering ($A = 2.2\text{–}3.4\text{ rad/s}$) collapses all 12 initial headings to $R = 0.91\text{–}0.98$ within `1.0 s` and yields `100%` open-arena goal reach from every heading. |
| **H4 — Long-Horizon History / Phase Memory (`16` frames)** | **FALSIFIES** *(exact cutoff at `L = 3` frames)* | `L = 3` (`0.10 s`) is bit-for-bit identical to `L = 16` (`JS = 0.0000`, `max_prob_diff = 0.0`); all 6 approach histories yield identical `97.5%` downstream routing. Only 2nd-order velocity/acceleration state (`t, t-1, t-2`) affects next-step output. |

### Best Mechanistic Model of Subject `exp_B`
The subject behaves as a **wall-aware global geodesic/shortest-path goal-directed navigator** targeting a fixed SE goal around `(0.90, 0.06)`, coupled to a **sinusoidal proportional heading controller** ($\dot{\theta} \approx A\sin(h^*(\mathbf{x}, \text{walls}) - h)$), **strict wall-avoidance physics**, and a **2nd-order (3-frame / `0.10 s`) kinematic filter** with stochastic velocity noise. Importantly, its planning updates dynamically from the full active `walls` array rather than relying on the `0.327 m`-range `field_of_view_boundary` sensory readout.

### Documented Behavioral Fidelity & Failure Modes
1. **High-Fidelity Regime:** Across every single-barrier edit (default, open, bottom/middle gap, shifted `x=0.5`, mirrored `x=0.2`) and the 3-wall U-trap, physical validity is **perfect** (`0.0%` wall crossings, `0.0%` OOB, `0.0%` NaNs) and default-arena closed-loop kinematics match recorded trajectories within overlapping 95% CIs.
2. **Failure Mode 1 — Concave Multi-Wall Local-Minimum Trap (`Novel Corridor Obstacle`):** Adding a horizontal blocking wall `[[0.40, 0.58], [0.80, 0.58]]` joining the default barrier creates a deep L-corner pocket; nearly all trajectories stall/orbit tightly at `(0.40, 0.42)` just below the obstacle tip (`reach_goal = 0.0%`, `visit_top = 0.0%`, speed drops `0.140 → 0.082 m/s`, `0.0%` wall crossings). This indicates a **spurious equilibrium / waypoint-clearance deadlock** when two internal walls require sequential detours around an interior junction.
3. **Failure Mode 2 — Unreachable Goal Crash (`Sealed Wall`):** Completely separating the start from the SE goal with a zero-gap wall (`[[0.8, 0.0], [0.8, 1.0]]`) causes `rollout()` to raise an unhandled `ValueError` (`zero-size array to reduction operation minimum`) instead of degrading gracefully to exploration or stalling.
4. **Subtle Open-Arena Curvature Bias:** Even in the completely open arena (`outer_walls`), trajectories from SW/W arc slightly northeast/east (`x ≈ 0.75, y ≈ 0.40`) before dropping straight South to `(0.90, 0.06)` rather than taking a pure straight Euclidean chord—consistent with either a slight south-wall repulsion / corridor bias or a residual preference for approaching `(0.90, 0.06)` from the north.

### Open Questions & Next Experiments
1. **Dissecting the L-Obstacle Trap Geometry:** Sweep the gap width and junction connectivity of the horizontal obstacle (`x_end = 0.78` disconnected vs. `0.80` connected; varying `y ∈ [0.35, 0.70]`) to distinguish whether the `(0.40, 0.42)` trap arises from a T-junction topological bug, a 2-hop shortest-path approximation limit, or wall-repulsion cancellation at wall endpoints.
2. **Probing Goal-Location Sensitivity & Outer-Wall Scaling:** Test whether expanding or shifting outer walls (e.g., `x ∈ [0, 1.2]`) moves the goal relative to the SE corner `(x_max - 0.10, y_min + 0.06)` or keeps it anchored at fixed metric coordinates `(0.90, 0.06)`.
3. **Resolving the Open-Arena Northward Arc:** Measure the exact single-step attractor bearing $h^*(x, y)$ in an open arena with the south wall moved to `y = -0.5` to test whether the slight northward arc from `(0.25, 0.25)` is caused by south outer-wall repulsion vs. an intrinsic goal-approach angle preference.

---

## Reproducibility & File Index

- **Scripts (`scripts/`):**
  - `common_metrics.py`: Shared frozen metrics, exact segment-segment wall-crossing detector, Shannon entropy, and bootstrap CI utilities.
  - `stage0_audit.py`: Subject audit, null-parity check, `100`-episode exploration & plots.
  - `stage1_probes.py`: Frozen recorded/synthetic/counterfactual probe builder & placement plots.
  - `stage2_baselines.py`: Episode-grouped 5-fold CV Ridge + MLP cue/timescale ablations & sensory-to-position confound test.
  - `stage3_rollouts.py` & `stage3_policy_map.py`: Default-arena multi-seed rollouts, 648-state policy/entropy map, and 6×6 basin-of-attraction rollouts.
  - `stage4a_wall_interventions.py`, `stage4b_history_interventions.py`, `stage4c_heading_sweeps.py`, `stage4d_followup.py`: Paired-seed causal interventions and mechanistic follow-up probes.
- **Primary Outputs (`results/`):**
  - `stage0_audit/{info.json, recorded_100.npz, stage0_summary.json, fig0_*.png}`
  - `stage1_probes/{DECISIONS.md, recorded_start_probes.npz, recorded_phase_probes.npz, synthetic_grid_probes.npz, counterfactual_probes.npz, fig1_probe_placements.png}`
  - `stage2_baselines/{stage2_cv_results.json, stage2_cv_table.csv, fig2_baselines.png}`
  - `stage3_rollouts/{stage3_rollouts.npz, stage3_rollout_summary.json, stage3_policy_map.npz, stage3_policy_summary.json, fig3_*.png}`
  - `stage4_interventions/{stage4a_wall_results.json, stage4a_wall_rollouts.npz, stage4b_history_results.json, stage4c_heading_results.json, stage4c_heading_sweeps.npz, stage4d_followup_results.json, fig4*.png}`
