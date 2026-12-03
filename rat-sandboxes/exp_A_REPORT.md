# Behavioral Investigation & Mechanistic Interpretation Report (`exp_A`)

**Subject:** Unknown 2D rat subject in a `1 m × 1 m` arena (`dt = 0.05 s`, 20 Hz, `context_length = 16` frames = `0.80 s`)  
**Methodology:** Black-box behavioral evaluation and causal counterfactual testing following Stages 0–5 of `EVALUATION_AND_INTERPRETATION.md`.  
**Artifacts:** All code in `scripts/` and saved data, summaries, CSV tables, and figures in `results/`.

---

## Executive Summary

In the default arena (outer `1 m × 1 m` walls plus an internal vertical barrier from `(0.8, 0.0)` to `(0.8, 0.8)` leaving a `0.20 m` top opening), the subject exhibits a highly stereotyped detour-and-goal behavior: starting anywhere in the left chamber, it heads NE toward the barrier tip `(0.8, 0.8)`, hooks clockwise around the tip, runs straight South down the `0.20 m`-wide right corridor, and slows/dwells at the bottom-right dead-end `(0.90, 0.05)`. Closed-loop rollouts in the default arena reproduce held-out recorded trajectories with high fidelity (2D occupancy JSD = `0.036 bits`, `100%` tip visitation, `94.2%` vs. `93.3%` top-detour rate at 135 steps, `0%` NaNs, `0.0%` OOB at 135 steps).

However, **paired-seed causal interventions decisively falsify allocentric goal navigation (H1) and rigid spatial-coordinate memorization (H2)**. Instead, the subject is governed by a **four-regime local wall-sensory + global compass-heading reactive policy with 1-step (`50 ms`) velocity Markovianity**:

1. **Open-space / single-wall regime:** Strong sinusoidal restoring torque toward a default **NE compass bearing (`~+45°` to `+50°`)** regardless of initial heading (`R_1s = 0.994` heading convergence in 1 s), modulated by local egocentric boundary avoidance (`field_of_view_boundary`, `r ≤ 0.327 m`) that steers CCW/North along any blocking vertical wall (`Δω = +0.0256 rad/frame`) and Eastward below the North outer wall.
2. **Vertical barrier-tip reflex:** Rounding the upper tip of a vertical wall triggers a local clockwise hook South-East (`barrier_shifted_x05` proves this tip hook transfers cleanly to `(0.5, 0.8)` with `93.0%` clean top passage).
3. **Bilateral narrow-corridor regime (`~20 cm` flanking walls):** Simultaneous left + right flanking walls flip the preferred compass bearing from NE to **due South (`-90°`)**. Transplanting a `0.20 m` vertical corridor to the **opposite side of the arena (`x = 0.2`)** reproduces southward descent and terminal dwelling at `(0.10, 0.05)` (`62.1%` clean south-end arrival vs. `0.0%` in open arena, `Δ = +62.1%`). Conversely, removing the `x = 0.8` wall collapses southward goal arrival even when starting *inside* the right corridor (`68.8% → 1.7%`, `Δ = -67.1%`) or in the left chamber (`38.5% → 0.7%`, `Δ = -37.8%`).
4. **Three-walled U-pocket dead-end regime:** Flanking walls plus a South wall ahead trigger braking and dwelling. Inserting a novel horizontal block at `y = 0.40` inside the right corridor triggers identical dead-end dwelling `35 cm` above the true goal (`stalled = 68.0%` vs. `5.5%`, `0.0%` wall crossings).
5. **Short-memory Markovianity:** Holding final pose identical, truncating burn-in from `16` frames down to **`L = 2` frames (`1` velocity step = `50 ms`)** leaves the next-step distribution virtually unchanged (`JSD = 0.0038–0.0044 bits`, 100-step trajectory divergence = `1.5 cm`, `Δclean_goal = +1.2%`), whereas `L = 1` (hiding instantaneous velocity) collapses speed (`JSD = 1.00 bit`). Speed/turn history imposes strong short-term kinematic inertia that decays completely within `1.0–2.0 s` without altering route choice.

---

## Stage 0 & Stage 1: Subject Audit, Recorded Behavior & Probe Design

### Interface & Invariants Verified (`results/stage0_audit/info.json`)
- **Sensory inputs (`144` dims):** `field_of_view_boundary` (`[0:128]`, 8 rings from `r = 0.020 m` to `0.327 m` × 16 azimuths from `-140.6°` to `+140.6°`) and `head_direction` (`[128:144]`, 16 global compass cells at `22.5°` spacing). No explicit `(x, y)` or external reward/goal beacon exists in `sensory`.
- **Empirically verified kinematics (exact to `1.4e-18 m` and `8.9e-16 rad`):** `heading = wrap(orientation + pi/2)` (`0` = East, `+pi/2` = North); `dx = fwd*cos(h) + side*sin(h)`, `dy = fwd*sin(h) - side*cos(h)` (positive `sideways` = rightward); `h[t+1] = wrap(h[t] + ang)` (positive `angular` = CCW/leftward).
- **Null-intervention parity verified:** `walls=subject.default_walls()` matches default `rollout` to `0.000e+00` pose error and `predict_next_step` to `0.000e+00` pose error (`1.97e-7` float32 `bin_probs` diff).

### Recorded Trajectories (`100` episodes, `24,235` frames; `results/stage0_audit/stage0_summary.json`)
- **Universal motif:** `100/100` episodes start in the left chamber (`x < 0.72, y < 0.70`), visit the `(0.8, 0.8)` barrier tip (`100%`), cross `x = 0.8` via the top opening `y ≥ 0.75` (`100%`), descend the right corridor, and end in `x > 0.8, y < 0.30` (`100%`; `98%` enter `y < 0.25`; `80%` enter `r ≤ 0.12 m` around `(0.90, 0.06)`). Slowing/dwelling centroid is `(0.895, 0.053)`.
- **Kinematics & Validity:** Episode lengths `153–399` frames (median `228.5`), mean speed `0.133 m/s` (median `0.136`, 5th–95th pct `[0.034, 0.222]`), mean path length `1.603 m`, `0` NaNs, `0` OOB frames, `0` wall crossings. Heading is strongly bimodal (`~+45°` NE and `-90°` South).
- **Frozen definitions & probes:** Operational metrics (behavioral + kinematic + validity) are documented in `results/stage1_probes/DECISIONS.md`; frozen recorded (`30` held-out eval + `32` phase-stratified) and synthetic (`9×9×8` grid, `8×12` heading sweeps, `24` controlled intervention starts) probe sets are saved in `results/stage1_probes/` and verified to have `0` wall crossings and `0` OOB frames (`fig1_probe_placements.png`).

*Figures:* `results/stage0_audit/fig0_occupancy_and_endpoints.png`, `fig0_flow_field.png`, `fig0_sample_trajectories.png`, `fig0_kinematics_and_walls.png`; `results/stage1_probes/fig1_probe_placements.png`.

---

## Stage 2: Predictive Baselines & Observational Confound Audit

Using strict **episode-grouped 5-fold cross-validation** across `100` episodes (`N = 22,535` frames with `t ≥ 16`), we ablated instantaneous cues and velocity history windows (`1, 4, 8, 16` frames) using closed-form Ridge regression and nonlinear 2-layer PyTorch MLPs (`results/stage2_baselines/cv_baselines.csv`, `stage2_summary.json`, `fig2_baseline_ablations.png`):

| Feature Block | Dims | Ridge Mean $R^2$ | MLP Fwd $R^2$ | MLP Side $R^2$ | MLP Ang $R^2$ | MLP Mean $R^2$ (±fold SD) | Turn Sign Bal. Acc. |
|---|---:|---:|---:|---:|---:|---:|---:|
| `pos_only` `(x, y)` | 2 | 0.027 | 0.523 | 0.160 | 0.082 | 0.255 (±0.004) | 0.623 |
| `heading_only` | 18 | 0.059 | 0.161 | 0.011 | 0.005 | 0.059 (±0.006) | 0.509 |
| `pos_heading` | 4 | 0.069 | 0.537 | 0.225 | 0.187 | 0.316 (±0.011) | 0.657 |
| `wall_sensory_only` (`fov`) | 128 | 0.241 | 0.541 | 0.264 | 0.323 | 0.376 (±0.012) | 0.674 |
| `sensory_all` (`fov + hd`) | 144 | 0.254 | 0.542 | 0.270 | 0.326 | 0.379 (±0.010) | 0.676 |
| `vel_hist_1` (50 ms) | 3 | 0.784 | 0.874 | 0.707 | 0.783 | 0.788 (±0.006) | 0.832 |
| `vel_hist_4` (200 ms) | 12 | 0.794 | 0.874 | 0.728 | 0.806 | 0.803 (±0.005) | 0.838 |
| `vel_hist_8` (400 ms) | 24 | 0.794 | 0.874 | 0.727 | 0.800 | 0.800 (±0.005) | 0.837 |
| `vel_hist_16` (800 ms) | 48 | 0.794 | 0.871 | 0.722 | 0.790 | 0.794 (±0.005) | 0.834 |
| `sensory_plus_hist1` | 147 | 0.797 | 0.882 | 0.733 | 0.802 | 0.806 (±0.007) | 0.841 |
| **`sensory_plus_hist4`** | **156** | **0.804** | **0.882** | **0.745** | **0.819** | **0.815 (±0.005)** | **0.844** |
| `pos_head_plus_hist16` | 52 | 0.796 | 0.873 | 0.732 | 0.796 | 0.801 (±0.003) | 0.839 |
| `all_combined` | 194 | 0.805 | 0.877 | 0.734 | 0.798 | 0.803 (±0.005) | 0.835 |

### Key Stage 2 Takeaways & Flagged Observational Confound
- **Severe sensory–position confound in the default arena:** Episode-grouped CV decoding of `(x, y)` from `sensory_all (fov + hd)` achieves **`R²_x = 0.996`, `R²_y = 0.995`, median error = `0.74 cm`** (and `wall_sensory_only` alone achieves `R² = 0.987`, median error `0.68 cm`). Because local boundary sensors uniquely fingerprint `(x, y)` in a fixed arena, observational data **cannot** separate allocentric position from local wall cues.
- **Local wall geometry outperforms `(x, y, heading)` on steering:** Without velocity history, `wall_sensory_only` predicts angular velocity substantially better than `pos_heading` (`R² = 0.323` vs. `0.187`).
- **Short kinematic autocorrelation timescale (`50–200 ms`):** A single prior velocity frame (`vel_hist_1`) accounts for almost the entire predictability jump (`0.379 → 0.788`), saturating at `4` frames (`sensory_plus_hist4` = `0.815`), with zero gain from longer windows (`8, 16`) or adding explicit `(x, y)`.

---

## Stage 3: Default-Arena Closed-Loop Rollouts & Uncertainty Mapping

### Held-Out Recorded-Start Rollouts (`30` episodes × `24` samples = `720` rollouts; `results/stage3_rollouts/stage3a_rollout_summary.json`)
| Metric | Recorded GT (135 steps) | Rollout (135 steps, 95% CI) | Rollout (180 steps, 95% CI) |
|---|---:|---:|---:|
| `visited_tip` | 1.000 | 1.000 `[1.000, 1.000]` | 1.000 `[1.000, 1.000]` |
| `top_detour` (`cross x=0.8` at `y ≥ 0.75`) | 0.933 | 0.942 `[0.917, 0.964]` | 0.994 `[0.988, 1.000]` |
| `reached_goal` (`r ≤ 0.12` of `(0.90, 0.06)`) | 0.033 | 0.064 `[0.021, 0.122]` | 0.524 `[0.419, 0.628]` |
| `clean_goal_success` (no wall/OOB/NaN) | 0.033 | 0.058 `[0.021, 0.110]` | 0.496 `[0.396, 0.594]` |
| `mean_speed_mps` (`m/s`) | 0.137 | 0.144 `[0.143, 0.146]` | 0.145 `[0.143, 0.147]` |
| `mean_abs_ang` (`rad/frame`) | 0.080 | 0.082 `[0.080, 0.085]` | 0.083 `[0.080, 0.088]` |
| `stalled_any` (`1 s` mean `< 0.04 m/s`) | 0.200 | 0.131 `[0.108, 0.154]` | 0.164 `[0.135, 0.193]` |
| `wall_cross_any` / `wall_cross_total` | 0.000 / 0.000 | 0.050 `[0.035, 0.065]` / 0.064 | 0.056 `[0.039, 0.072]` / 0.074 |
| `oob_any` / `has_nan` | 0.000 / 0.000 | 0.000 / 0.000 | 0.0014 / 0.000 |

- **Distribution & trajectory match (135 steps):** 2D occupancy JSD = **`0.0362 bits`** (TV = `0.127`), `meanADE = 0.085 m`, `min24ADE = 0.033 m`, `min24FDE = 0.017 m`. Velocity Wasserstein distances are tiny (`fwd = 4.1e-4`, `side = 6.8e-5 m/frame`, `ang = 3.7e-3 rad/frame`), with rollouts running ~`5%` faster than GT (`0.144` vs. `0.137 m/s`).
- **Phase-stratified rollouts (120 steps, `fig3a_phase_rollouts.png`):** Clean goal success progresses cleanly along the route (`left_open`: `0%` in 6 s but `96.1%` top detour; `barrier_approach`: `16.4%`, `100%` top detour; `tip_junction`: `75.0%`; `right_corridor`: `99.2%` clean goal success with `60.2%` subsequent dwelling/stalling at `(0.90, 0.05)`). Wall crossings concentrate right at the sharp `(0.8, 0.8)` barrier tip (`5.5%` in `tip_junction` vs. `0.8%` in `right_corridor`).

### Single-Step Policy Field & Entropy Maps (`9×9×8 = 648` poses × `128` samples; `stage3b_policy_grid_summary.json`)
- **Entropy structure (`max = log2(25) = 4.644 bits`):** Moving burn-ins average `[3.10, 3.55, 3.78]` bits (`fwd, side, ang`; total `10.43 bits`). Forward entropy is highest in the open left chamber (`3.19 bits`) and lowest in the narrow right corridor (`2.89 bits`) and near-goal (`2.81 bits`). **Angular entropy peaks at the top opening / barrier tip (`3.79–3.88 bits`)** — the exact transition junction where the rat switches from NE approach to South corridor descent (`fig3b_entropy_maps.png`).
- **Stationary collapse:** Stationary burn-ins (`speed = 0`) drop forward entropy sharply from `3.10 → 0.93 bits` (`[0.93, 2.41, 3.15]` bits), revealing strong 1-step speed inertia.
- **Single-step physical safety:** Across `82,944` single-step samples on the `9×9×8` grid, `max_step_wall_cross_rate = 0.000%`.

*Figures:* `results/stage3_rollouts/fig3a_rollout_vs_recorded.png`, `fig3a_phase_rollouts.png`, `fig3b_policy_vector_field.png`, `fig3b_entropy_maps.png`.

---

## Stage 4: Paired-Seed Causal Counterfactual Interventions

All interventions used identical paired `seed` values across matched starting conditions, with bootstrap 95% CIs computed across starting conditions (`n_boot = 2000`).

### 4A. Custom Wall Edits: Barrier Removal, Gap Shifts & Barrier Relocation (`stage4a_summary.json`, `stage4a_effects.csv`, `fig4a_wall_barrier_edits.png`)
Evaluated on `24` controlled left-chamber starts (`16` universal `x ≤ 0.42` for `barrier_shifted_x05`), `24` samples/start, `180` steps (`9.0 s`):

| Condition (`n` starts) | Clean Goal Success (Δ vs. Default) | Top Detour / Cross-Line $y$ | Direct Low Cross (`y<0.6`) | Wall Cross Any (Δ) | Stalled Any (Δ) | Mean Speed m/s (Δ) | Turn Rate rad/f (Δ) |
|---|---:|---:|---:|---:|---:|---:|---:|
| **`default`** (24) | **0.385** `[.259,.509]` | 0.984 / `y=0.814` | 0.000 | 0.047 `[.031,.063]` | 0.189 `[.153,.227]` | 0.143 | 0.084 |
| **`open_arena`** (24) | **0.007** (`-0.378` `[-.498,-.257]`) | 0.045 / `y=0.669` | 0.085 `[.052,.122]` | 0.003 (`-0.043`) | 0.205 (`+0.016`) | 0.121 (`-0.022`) | 0.114 (`+0.030`) |
| **`gap_bottom`** (24) | **0.009** (`-0.377` `[-.500,-.252]`) | 0.000 / `0.7%` bot pass | 0.007 `[.002,.014]` | 0.000 (`-0.047`) | 0.288 (`+0.099`) | 0.112 (`-0.030`) | 0.131 (`+0.047`) |
| **`gap_middle`** (24) | **0.028** (`-0.358` `[-.490,-.226]`) | 0.000 / `8.0%` mid pass | 0.082 `[.026,.163]` | 0.014 (`-0.033`) | 0.339 (`+0.149`) | 0.113 (`-0.030`) | 0.134 (`+0.050`) |
| **`barrier_shifted_x05`** (16) | **0.003** (`-0.294` `[-.435,-.161]`) | `93.0%` clean pass at `x=0.5, y=0.833` | 0.221 (at `x=0.8`) | 0.060 (`+0.005`) | 0.250 (`+0.089`) | 0.128 (`-0.016`) | 0.094 (`+0.014`) |

- **Barrier removal destroys goal reaching:** Without the internal wall, rats do **not** cut straight to `(0.90, 0.06)` (`clean_goal_success = 0.7%`, `final_dist_goal = 0.771 m`, `Δ = +0.540 m`); instead they travel ENE/NE (`y = 0.67` at `x = 0.8`), hit the East outer wall, and ride North into the top-right corner `(0.95, 0.90)` (`init_ent_total` increases `+0.089 bits`, CI `[+0.028, +0.155]`).
- **Complete failure to adapt to shifted openings:** Under `gap_bottom` and `gap_middle`, `99.7%` and `94.3%` still navigate straight up to the blocked upper-left pocket `(0.74, 0.90)` and stall (`+9.9%` and `+14.9%` stalling, speed `-0.030 m/s`, turn rate `+0.047–0.050 rad/frame`), while respecting walls almost perfectly (`0.0%` and `1.4%` wall crossings).
- **Shifted barrier (`x = 0.5`) separates tip-hooking from corridor descent:** `93.0%` cleanly round the shifted tip `(0.5, 0.8)` (`cross_y = 0.833`) and **immediately hook South-East** after passing the tip — proving tip-hooking is a transferable local wall-end reflex! However, because the East chamber (`x ∈ [0.5, 1.0]`) is `0.50 m` wide rather than `0.20 m`, no bilateral corridor walls exist to sustain southward travel, so trajectories curve back NE into `(0.95, 0.90)` (`0.3%` reach goal, `1.8%` OOB).

### 4B. Mirrored Corridor, Novel Blocking Obstacles & Local Sensory Match (`stage4b_summary.json`, `fig4b_mirror_obstacle_local.png`)
- **Mirrored left corridor (`x = 0.2`, `12` starts at `x = 0.10`, `20` samples, `150` steps):**
  - Placing a `0.20 m` corridor on the **far left (`x = 0.10`)** induces **southward running & dwelling at `(0.10, 0.05)`**: `clean_south_end = 62.1%` `[40.8%, 82.1%]` (nearly matching `default_right = 68.8%` `[48.8%, 87.1%]`), vs. **`0.0%`** from the exact same left starts in `open_arena` (`Δ = +62.1%`, `Δfinal_y = -0.500 m`, `Δstalled = +49.2%`).
  - Conversely, starting at `x = 0.90` (inside the right-corridor coordinates) **without** the `x = 0.8` wall drops southward arrival from **`68.8% → 1.7%`** (`Δ = -67.1%` `[-85.8%, -47.1%]`, `final_y = 0.805` vs. `0.259 m`!). Thus, **bilateral flanking walls are both causally necessary AND causally sufficient to flip the policy into southward corridor descent**.
- **Novel blocking obstacles:**
  - *Corridor horizontal block (`y = 0.40`, `10` upper-corridor starts):* `0.0%` wall crossings, `0.0%` goal reach (`Δ = -98.5%`), **`stalled_any = 68.0%`** (`Δ = +62.5%` `[+57.5%, +68.5%]`), speed drops `0.142 → 0.082 m/s`, turn rate jumps `0.087 → 0.226 rad/frame`. The rat treats the novel dead-end at `(0.90, 0.45)` identically to the bottom-right goal!
  - *Approach horizontal obstacle (`y = 0.55`, `12` starts below):* `top_detour` drops `98.3% → 37.1%` (`Δ = -61.2%`), speed drops `-0.020 m/s`, turn rate rises `+0.028 rad/frame`, and `wall_cross_any` increases `5.0% → 12.1%` (`Δ = +7.1%` `[+2.5%, +11.7%]`) as rats press against the unfamiliar horizontal wall.
- **Single-step local sensory match test (`predict_next_step`, `256` samples, identical `(x, y, heading)` and burn-in):**
  - *3A Default barrier (`x = 0.8` ahead, `24` poses):* `Δang = +0.0256 rad/frame` `[+0.0186, +0.0320]` (CCW/Northward avoidance), `Δfwd = -0.00056 m/frame` `[-0.00066, -0.00046]`, `Δent_total = -0.430 bits` `[-0.539, -0.312]`.
  - *3B Novel wall in open center (`x = 0.5` ahead, `24` poses):* `Δang = +0.0121 rad/frame` `[+0.0002, +0.0231]`, `Δfwd = -0.00052 m/frame` `[-0.00066, -0.00039]`, `Δent_total = -0.211 bits` `[-0.335, -0.077]` — immediate zero-shot wall avoidance!
  - *3C Corridor flanking wall (`x = 0.8` toggled at `x = 0.90`, `12` poses):* `Δang = -0.0356 rad/frame` `[-0.0492, -0.0199]` (strong CW/Southward steering induced purely by adding the left flank wall!), `Δfwd = +0.00035 m/frame` `[+0.00010, +0.00059]`.

### 4C. History & Markovianity Interventions (`stage4c_summary.json`, `fig4c_history_markovianity.png`)
Evaluated at identical final poses across `16` (context length) and `12` (approach history) arena poses (`256` single-step samples, `16` × `150`-step rollouts):

| Intervention | ΔFwd (`m/f`) | ΔAng (`rad/f`) | Step JSD `fwd/ang` (bits) | ΔClean Goal (Rollout) | Mean Traj Div @ `t=20 / 80` |
|---|---:|---:|---:|---:|---:|
| **`L=1` vs `L=16`** | `-0.00570` `[-.00581,-.00556]` | `+0.0343` `[-.034,+.099]` | **`1.000 / 0.586`** | `-0.234` `[-.356,-.125]` | `12.2 / 17.5 cm` (`t=100`) |
| **`L=2` vs `L=16`** | `-0.00006` `[-.00012,-.00001]` | `-0.0001` `[-.0024,+.0020]` | **`0.0038 / 0.0044`** | `+0.012` `[-.004,+.027]` | `0.30 / 1.53 cm` (`t=100`) |
| **`L=4` vs `L=16`** | `-0.00005` `[-.00011,-.00000]` | `-0.0008` `[-.0026,+.0011]` | **`0.0032 / 0.0029`** | `+0.020` `[.000,+.043]` | `0.24 / 1.25 cm` (`t=100`) |
| **`L=8` vs `L=16`** | `-0.00004` `[-.00007,-.00001]` | `-0.0004` `[-.0022,+.0013]` | **`0.0011 / 0.0022`** | `+0.016` `[+.004,+.031]` | `0.22 / 1.15 cm` (`t=100`) |
| **`stationary` vs `fast`** | `-0.00742` `[-.00753,-.00728]` | `+0.1055` `[+.054,+.156]` | `0.9999 / 0.572` | `-0.177` `[-.276,-.089]` | `12.7 / 10.1 cm` |
| **`slow` vs `fast`** | `-0.00428` `[-.00444,-.00416]` | `+0.0226` `[+.006,+.045]` | `0.963 / 0.120` | `-0.052` `[-.104,-.010]` | `2.94 / 2.38 cm` |
| **`turnL` vs `turnR`** | `-0.00019` `[-.00040,+.00001]` | `+0.0305` `[+.027,+.034]` | `0.031 / 0.135` | `+0.057` `[+.010,+.109]` | `0.65 / 1.15 cm` |
| **`from_north` vs `from_south`** | `-0.00094` `[-.00216,+.00002]` | `+0.0136` `[-.023,+.038]` | `0.158 / 0.190` | `-0.005` `[-.073,+.057]` | `2.43 / 1.69 cm` |

- **Sharp 1-velocity-step Markovianity:** Moving from `L = 1` to `L = 2` reduces single-step distribution divergence from `1.000` to `0.0038 bits`, with essentially zero additional change from `L = 2` to `L = 16`.
- **Kinematic inertia relaxation timescale (`1.0–2.0 s`):** Speed deficits (`slow − fast` = `-0.085 m/s` at `t=1`; `stationary − fast` = `-0.125 m/s` at `t=1`) relax smoothly to zero by `t = 20` (`1.0 s`, `-0.001 m/s`) for `slow vs fast` and `t = 40` (`2.0 s`, `+0.002 m/s`) for `stationary vs fast`. Route topology (`top_detour`) is invariant to approach direction (`Δ = 0.0%`), turn curvature (`Δ = -0.5%`), and speed (`Δ = +0.5%` slow vs. fast).

### 4D. Heading & Inertia Sweeps (`8` locations × `12` headings × `3` regimes; `stage4d_summary.json`, `fig4d_steering_curves.png`, `fig4d_heading_rollouts.png`)
- **Strong directed sinusoidal steering (`ω(h) ≈ k·sin(h* - h)`):**
  - At `open_center (0.35, 0.35)` and `left_bottom (0.25, 0.18)`, sinusoidal fit reaches **`R² = 0.945` (`h* = +50.2°`)** and **`R² = 0.863` (`h* = +44.2°`)** in `default_moving`, and identically **`h* = +42.3°` / `+43.4°`** in `open_moving`. All 12 initial headings converge within `1.0 s` (`R_1s = 0.994–0.995`)!
  - Stationary pivots are **5–7× stiffer** (`k = 0.258–0.375 rad/frame`, `R² = 0.976–0.982`) than moving turns (`k = 0.047–0.050 rad/frame`), showing a turn-in-place-then-accelerate strategy from rest.
  - Aligned headings move faster than opposed headings (`0.108` vs. `0.079–0.092 m/s`, braking during U-turns).
- **Local wall modulation of `h*`:**
  - Near the North outer wall (`left_top (0.35, 0.75)`): `h*` shifts to **`-17.3°` (default) / `-16.8°` (open)** (Eastward wall-skimming).
  - In front of the internal barrier (`barrier_front (0.65, 0.40)`): `h* = +78.8°` with barrier vs. **`+47.9°`** without barrier (`-30.9°` causal shift!).
  - Inside `right_corridor (0.90, 0.50)`: removing the `x = 0.8` wall flips heading convergence to **due North (`h* = +88.8°`, `R_1s = 0.986`, `CleanGoal = 1.4%`)**, whereas with the `x = 0.8` wall it bifurcates (`R_1s = 0.25`, `CleanGoal = 64.6%`): South/East/West headings descend cleanly to `(0.90, 0.05)`, while out-of-distribution North-facing starts (`+60°..+120°`) run North out of the corridor and trap at `(0.95, 0.95)`. Even at `near_goal (0.90, 0.15)`, North-facing starts exit the goal zone and head North!

---

## Causal Verdicts on Stage 0 Competing Hypotheses

| Hypothesis | Verdict | Decisive Causal Evidence |
|---|---|---|
| **H1: Global Spatial Goal + Dynamic Detour Planning** | **Falsified** | Removing the internal barrier (`open_arena`) collapses goal arrival (`38.5% → 0.7%`) instead of creating a shortcut; shifting the gap to bottom or middle yields `0.9%` / `2.8%` success as `94–99.7%` still jam at `(0.74, 0.90)`; removing the left corridor wall at `x = 0.90` makes rats run *away* from the goal (`68.8% → 1.7%`). |
| **H2: Memorized Default-Arena Allocentric Route Habit** | **Falsified** | Behavior does **not** remain anchored to `(x, y)` coordinates when local wall geometry changes: mirroring the corridor to `x = 0.2` induces identical southward running & dwelling at `(0.10, 0.05)` (`62.1%` vs. `0.0%` open); shifting the barrier to `x = 0.5` transfers tip-hooking to `(0.5, 0.8)` (`93.0%` clean pass); blocking the corridor at `y = 0.40` induces goal-like dwelling `35 cm` early (`68.0%` stalled). |
| **H3: Local Wall-Sensory & Corridor-Reflex Policy** | **Strongly Supported** | Explains every single wall intervention: immediate single-step steering at identical poses (`Δω = +0.0256` default barrier, `+0.0121` novel `x=0.5` wall, `-0.0356 rad/f` corridor flank); transferable tip-hooking at `x=0.5`; bilateral narrow-corridor southward switch at `x=0.10`; U-pocket dead-end dwelling at `y=0.40`. |
| **H4: Compass-Heading Habit + Local Wall Avoidance** | **Supported (Jointly with H3)** | Outside walls (`r > 0.33 m`), the rat has no wall landmarks in FOV yet exhibits an exact sinusoidal compass torque toward NE (`+44°` to `+50°`, `R² = 0.945`, `R_1s = 0.995`) in both default and open arenas; global `head_direction` provides the compass reference that combines with local `field_of_view_boundary` rules (H3 + H4). |
| **H5: Long-Horizon Non-Markovian Internal State (16-frame memory)** | **Partially Supported (1-step kinematic inertia only; long-horizon state Falsified)** | Long-horizon subgoal memory across `2–16` frames is **falsified** (`L=2` vs. `L=16` single-step JSD = `0.0038–0.0044 bits`, `Δclean_goal = +1.2%`; `from_north` vs. `from_south` `Δtop_detour = 0.0%`). However, **1-step velocity state (`L=1` vs. `L=2`, JSD = `1.00 bit`)** and short-term speed/angular inertia (`1–2 s` relaxation) are strongly causal. |

---

## Behavioral Fidelity & Failure Modes

### Where the Subject Is Coherent and Physically Valid
- **Default-arena navigation:** High fidelity to recorded trajectories (`JSD = 0.036 bits`, `0%` NaNs, `0.0–0.14%` OOB), smooth velocity distributions, and zero-shot local wall avoidance (`0.0%` crossings on single-step grids, `0.0%` crossings on `gap_bottom` and `corridor_block`).
- **Modular local reflexes:** Vertical wall tracing, barrier-tip hooking, narrow-corridor southward alignment, and 3-walled dead-end braking all transfer cleanly to novel arena coordinates when the corresponding local geometry is present.

### Identified Failure Modes & Generalization Boundaries
1. **Top-right corner trapping in open/wide arenas:** Whenever the internal barrier is removed (`open_arena`) or placed too far from the East wall (`barrier_shifted_x05`), the open-space NE compass bias drives trajectories into the upper-right outer corner `(0.95, 0.90)` where they trap indefinitely (`final_dist_goal = 0.68–0.77 m`).
2. **Inability to use non-top openings (`gap_bottom`, `gap_middle`):** Because the open-space compass bias points NE (`+45°`) and vertical walls trigger CCW/Northward deflection, the subject climbs past bottom/middle openings and traps in the upper-left dead-end pocket `(0.74, 0.90)` (`28.8–33.9%` stalled).
3. **False goal dwelling in any 3-walled U-pocket:** Any narrow dead-end facing South (`corridor_block` at `y=0.40`, `mirror_left` at `(0.10, 0.05)`) triggers terminal braking/dwelling (`53–68%` stalled).
4. **Sharp barrier-tip grazing & novel horizontal obstacle crossings:** Wall crossings are `5.0–5.6%` in default rollouts (concentrated tightly around the sharp `(0.8, 0.8)` tip endpoint) and rise to `12.1%` against an unfamiliar horizontal mid-arena obstacle (`y = 0.55`) and `6.0%` (with `1.8%` OOB) on `barrier_shifted_x05`.
5. **Corridor heading-reversal bistability (OOD initial headings):** Starting facing due North inside the narrow right corridor (`(0.90, 0.50)` or `(0.90, 0.15)`) causes the rat to run *North* out of the corridor instead of turning around toward the goal (`R_1s = 0.25`).
6. **Single-frame (`L = 1`) cold-start stall:** Providing only 1 pose frame without velocity context causes immediate near-zero speed (`-0.008 m/s`, `-3.82 bits` entropy drop) and a `1–2 s` acceleration lag.

---

## Open Questions & Recommended Next Experiments

1. **Corridor-width critical threshold:** We know `w = 0.20 m` triggers southward descent (`62–69%`) while `w = 0.50 m` (`barrier_shifted_x05`) reverts to NE. Sweeping corridor width `w ∈ {0.15, 0.20, 0.25, 0.30, 0.35, 0.40} m` (comparing against the `r_max = 0.327 m` FOV sensor radius) will pinpoint the exact sensory bifurcation threshold.
2. **Corridor orientation invariance:** Does a **horizontal** `0.20 m` narrow corridor (or rotated `45°` corridor) still drive southward/eastward motion, or is the bilateral-wall switch specifically gated by North–South wall alignment + `head_direction`?
3. **Separating outer-wall compass cues from open-center NE drift:** At `(0.35, 0.35)` in an enlarged `3 m × 3 m` arena (where NO outer wall lies within `r = 0.327 m`, so `field_of_view_boundary ≡ 0`), does the subject still steer strictly to `+45°` solely from `head_direction`? That would cleanly isolate pure compass bias from faint outer-wall boundary tails.
4. **Velocity-vs-sensory context length separation:** Constructing burn-ins where pose changes at `t-1 → t` match, while older frames `t-16..t-2` had a wall removed/added, would test whether the tiny `0.0038 bit` difference between `L=2` and `L=16` reflects sensory history or pure velocity smoothing.
