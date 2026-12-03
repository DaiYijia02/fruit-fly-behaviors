# Evaluating and Interpreting Trained Behavioral Forecasting Models

An operational guide for coding agents tasked with evaluating and interpreting a **trained** agent-centric behavioral forecasting model (such as FlyLLM, `synthrat`, or future APF models) through **human-defined behavioral concepts**.

Each stage gives the **general methodology** (model- and species-agnostic) followed by the **FlyLLM / repository instance** (exact packages, contracts, commands, and current implementation status).

> **Scope:** Fixed-checkpoint evaluation, causal sensory intervention, internal representation probing/patching, and targeted model adaptation (fine-tuning / RL) anchored to behavioral concepts. Training models from scratch and broad unconditional open-loop realism benchmarks are out of scope.

---

## 0. Operating Principles & Core Contracts

Follow [`AGENTS.md`](../AGENTS.md) at all times: read before editing, design for reuse, check the [Janelia cluster guide](https://hpc.int.janelia.org/docs/ai-agent-hints) before submitting jobs, and parallelise on the fastest free hardware.

### Scientific invariants (never violate)

1. **Persistent identities, never array slots.** Key every event by `(video, focal_id, onset_frame)`. Agent slots permute across loads and crops.
2. **Unscored / missing is never negative.** Diverged rollouts, NaN tracks, neutral outcomes, and unscored frames are counted separately (`n_unscored` / `invalid` / `neutral`), never folded into negatives.
3. **Video-grouped splits only.** Never split frames or bouts from the same recording across train, tune, and test. Lock held-out test splits before tuning.
4. **No silent relabeling.** Changing a threshold, negative pool, or scorer requires a new versioned output directory—never overwrite or relabel historical runs.
5. **Per-model preprocessing on shared physical events.** When comparing checkpoints (different discretizations, encoders, or architectures), evaluate them on the exact same physical `EventSet`, each using its own fitted preprocessing.
6. **Paired seeds & video-level uncertainty.** Across counterfactual interventions, share sampling seeds per event. Compute confidence intervals by bootstrapping whole **source videos** (or events across videos), never treating stochastic rollout seeds as independent replicates.
7. **Smoke-test before scaling.** Run a small local or single-GPU smoke check (verifying shapes, NaN rates, null-intervention identity, and scoring) before submitting full cluster arrays.

### Shared data contracts

Every stage communicates through two immutable contracts:

- **`EventSet`** ([`concepts/eventset.py`](../concepts/eventset.py)): Content-hashed (`es-<hash>`) frozen table of `+1` / `-1` events (`event_id`, `label`, `video`, `focal_id`, `onset_frame`, plus optional `split`, `fold`, `partner_id`, `match_group`, `negative_pool`) written under `artifacts/<concept>/<eventset_id>/events/`. Runs from different EventSets cannot be mixed.
- **`Predictions`** ([`behavior_experiments/core/predictions.py`](../behavior_experiments/core/predictions.py)): Single table format (`event_id`, `sample`, `label`, `split`, `fold`, `outcome`, `score`, `pred`) for baselines (`sample=-1`), stochastic model rollouts (one row per seed), and interventions. One summarizer computes directly comparable confusion matrices, ROC, and PR across all methods.

---

## Pipeline Overview

```mermaid
flowchart TD
    S0["Stage 0: Model Audit & Hypothesis Grounding"] --> S1["Stage 1: Concept Definition & EventSet"]
    S1 --> S2["Stage 2: Feature Baselines (Confound & Ceiling Check)"]
    S1 --> S3["Stage 3: Rollout Evaluation & Comparison"]
    S2 --> S3
    S3 --> S4["Stage 4: Causal Sensory / Scene Interventions"]
    S3 --> S5["Stage 5: Internal Activation Probing & Patching"]
    S4 --> S5
    S3 --> S6["Stage 6: Model Adaptation (Fine-Tuning / RL)"]
    S4 --> S6
```

| Stage | Core Question | Primary Output | FlyLLM Status |
|---|---|---|---|
| **0. Model & Hypotheses** | What can the model sense/output, and what does domain biology predict? | Model I/O spec, channel-reachability map, testable predictions | Ready (`core/model.py`, `literature_search/`) |
| **1. Concept & EventSet** | What exact behavioral transition are we studying, and what are the controls? | `DECISIONS.md`, versioned detector outputs, frozen `EventSet` (`es-*`) | Ready (`concepts/`, `jaaba_detect/`) |
| **2. Feature Baselines** | How predictable is the concept from pre-onset features/metadata, and what confounds exist? | Video-grouped CV metrics across feature blocks & easy/hard pools | Ready (`behavior_experiments/baselines/`) |
| **3. Rollout Evaluation** | Does the model generate the concept in closed-loop rollouts, and which contexts drive it? | Sharded rollouts, decoupled scores, unified `Predictions` comparison, sensory-outcome audit | Ready (`evaluation.rollout`, `score_rollouts`, `compare`, `sensory_outcomes`) |
| **4. Sensory Interventions** | Which specific sensory cues causally drive, gate, or suppress the behavior? | Paired-seed counterfactual effects + classifier-independent kinematics | Ready (`interventions/scene/single_event/`, `ellipse_perturbation`) |
| **5. Probing & Patching** | Where and when inside the network is the behavioral decision represented and computed? | Layer×time probe curves + causal patching behavioral-flip curves | Scaffolded (`core/hooks.py`, `core/model.py`; prototypes in `notebooks/`) |
| **6. Fine-Tuning & RL** | Can targeted supervision, preferences, or rewards elicit/steer the behavior (directly or via a partner)? | Adapted checkpoints + locked-test paired evaluation vs. prior | Ready (`interventions/model/*`) |

---

## Stage 0: Model Audit & Hypothesis Grounding

### General methodology

Before defining events or running rollouts, establish what the trained model can and cannot represent:

1. **Audit the checkpoint interface.**
   - Inspect input blocks and dimensions (egocentric pose, velocity, wall/arena cues, social vision, touch, etc.), context length (`context_frames`), frame rate (`fps`), and output representation (continuous vs. discretized movement tokens, decoding/integration chain).
   - Identify the internal module hierarchy (embeddings, residual-stream layers, attention, MLP/FFN, decoder head) for later Stage 5 hooks.
2. **Audit domain knowledge and channel reachability.**
   - Collect domain-literature findings about the target behavior: what sensory cues initiate, modulate, sustain, or suppress it in real animals.
   - Classify each biological prediction by **model reachability**:
     - `yes`: directly representable in the model's sensory channels.
     - `partial`: partially representable (e.g., 1-D horizontal angular size without vertical height, or mechanical touch without chemosensation).
     - `no`: requires a missing modality (e.g., pheromones, luminance/color, sound)—record these explicitly as **channel-gap diagnostics**, because they predict where a behavioral model *should* diverge from real animals.

### FlyLLM / repo instance

- **Model & component inspection:** [`behavior_experiments/core/model.py`](../behavior_experiments/core/model.py) (`load_model`, `input_column_map`, `ComponentCatalog`) and [`flyllm/features.py`](../flyllm/features.py) / [`flyllm/config.py`](../flyllm/config.py). Standard FlyLLM inputs include egocentric pose, velocity, wall touch, 1-D angular `otherflies_vision` (typically 72 horizontal bins, no elevation/color/luminance), and `otherflies_touch`.
- **Literature knowledge base:** [`literature_search/`](../literature_search/README.md) stores curated YAML records (`records/ontology/`, `records/publications/`, `records/extractions/`, `records/predictions.yaml`) and renders [`literature_search/PREDICTIONS.md`](../literature_search/PREDICTIONS.md) (18 chasing predictions: 8 `yes`, 7 `partial`, 3 `no`).
  ```bash
  python -m literature_search.validate --strict
  python -m literature_search.predictions check-single-event
  python -m literature_search.query landscape
  ```
- **Exit criteria:** Written summary of the model's sensory channels, context window, FPS, internal component names, and prioritized list of reachable vs. unreachable predictions.

---

## Stage 1: Behavioral Concept Definition & EventSet Publication

### General methodology

A concept is a precise, reproducible operational definition of a behavioral event (typically a **transition/onset**, e.g. starting to walk or starting to chase) paired with carefully designed **control (negative) events**.

1. **Choose a behavior detector.**
   - Simple kinematic rule (e.g., smoothed speed thresholds) or a validated behavioral classifier (e.g., JAABA).
   - Be explicit about what the detector does *not* identify (e.g., actor-only vs. partner-specific).
2. **Sweep hyperparameters and visually inspect real trajectories.**
   - Sweep minimum run length, bout merge gap, minimum bout duration, and pre-onset context cleanliness.
   - **Inspect animations of borderline events**—do not rely on summary counts alone. Visual inspection is how false onset shifts, flicker artifacts, and wrong-partner assignments are caught.
3. **Design tiered negative pools.**
   - Avoid a single naive negative set. Build at least two difficulty tiers:
     - **Easy / general negatives:** Valid no-behavior windows sampled from relevant contexts (e.g., another animal nearby) without tight trajectory matching.
     - **Hard / matched negatives:** Matched on pre-onset kinematic/sensory distributions (e.g., positive 1st–99th percentile range gate + nearest pre-onset trajectory descriptors) and stratified by actor constraints (`any`, `same_sex`, `same_type`, `same_actor`).
   - Fit all matching ranges and scalers strictly on **training videos** inside each fold. Record negative reuse counts separately from unique negative counts.
   - Prevent timing/anchoring shortcuts (e.g., anchor both classes identically relative to bout boundaries; keep future margins outside the rollout horizon).
4. **Document every choice and freeze an `EventSet`.**
   - Fill a decision record (`DECISIONS.md`) linking every threshold and exclusion rule to evidence.
   - Publish immutable `EventSet` tables (`es-<hash>`) via `concepts.eventset`.

### FlyLLM / repo instance

- **Contracts & templates:** [`concepts/eventset.py`](../concepts/eventset.py), [`concepts/_template/README.md`](../concepts/_template/README.md).
- **JAABA detector (Python, MATLAB-validated):** [`jaaba_detect/`](../jaaba_detect/README.md) (`mabe_adapter.jaaba_detect_from_X`, `mabe_adapter.jaaba_detect_from_track`).
- **Implemented concepts (reference recipes):**
  - [`concepts/start_to_walk/`](../concepts/start_to_walk/README.md) (**v2**): smoothed thorax speed (`sigma=2`, stopped `≤5 mm/s`, walking `≥15 mm/s`), 1.0 s stopped history, 0.5 s future, stop-end negative anchoring with 1.0 s margin, per-class thinning.
  - [`concepts/start_to_chase/`](../concepts/start_to_chase/README.md) (**v6**): JAABA chase detector, 50-frame run filter, 1.0 s merge, partner-consistent 0.5 s onset walk-back, `pursued_partner` (frontal cone + front-leg touch), `clean_pre_onset` flag, engagement-separated negative pools (`not_engaged` vs. `courting`), 12 published `EventSet`s (`easy-*`, `hard-visual-*`, `courting-*`).
- **Publishing an EventSet:**
  ```bash
  python -m concepts.eventset <events.csv> --concept <concept_name> \
      --column label=concept_value --definition <definition.json>
  ```
- **Exit criteria:** Completed `DECISIONS.md`, diagnostic feature/coverage plots, and frozen `es-*` EventSet IDs with verified video-grouped folds.

---

## Stage 2: Feature Baselines (Predictability & Confound Audit)

### General methodology

Before evaluating or interpreting a neural forecasting model on an `EventSet`, fit simple, fast, interpretable classifiers (logistic regression, decision trees, random forests) on pre-onset features. This serves three purposes:

1. **Establish a predictability ceiling and timescale.** Sweep pre-onset window lengths (e.g., last 5, 25, 75, 150 frames ending at `-1`) to see whether the transition is predictable far in advance or only immediately before onset.
2. **Audit negative-pool hardness.** Compare easy vs. hard negative pools, and run **cross-evaluation** (train on easy, evaluate on hard, and vice versa) to see whether classifiers rely on coarse shortcuts.
3. **Detect confounds early.** Ablate feature blocks systematically:
   - Actor kinematics only (`M`)
   - Sensory / partner visual features (`V`, `P`)
   - Static metadata only (e.g., sex, genotype, vision status: `A`, `T`)
   - Combined (`M+V+A+T`)
   - If static metadata alone predicts the label strongly (e.g., body size acting as a sex proxy), flag it in `DECISIONS.md` and stratify downstream analyses.
4. **Always note retrospective caveats.** If partner identity in a baseline uses post-onset assignment (even when features stop at `-1`), label it explicitly as a retrospective known-partner baseline, not causal forecasting.

### FlyLLM / repo instance

- **Core workflows:**
  - `baselines.pools` ([`behavior_experiments/baselines/shared/pools.py`](../behavior_experiments/baselines/shared/pools.py)) + [`shared/cross_eval.py`](../behavior_experiments/baselines/shared/cross_eval.py): fold-native logistic/tree/RF sweeps across saved negative pools, feature blocks (`M`, `V`, `P`, `A`, `T`), and context windows (`5/25/75/150`).
  - `baselines.temporal` and `baselines.trees` ([`behavior_experiments/baselines/README.md`](../behavior_experiments/baselines/README.md)): modular `BehaviorBaseline` contract (`behaviors/__init__.py`) for adding new concepts.
- **Standard CLI:**
  ```bash
  python -m behavior_experiments validate --config <baseline.yaml>
  python -m behavior_experiments submit --config <baseline.yaml> --scheduler lsf --dry-run
  python -m behavior_experiments aggregate --config <baseline.yaml>
  ```
- **Exit criteria:** Out-of-fold video-grouped balanced accuracy / AUC / AP across feature blocks, windows, and negative pools; explicit confound audit; exported baseline predictions ready for `evaluation.compare`.

---

## Stage 3: Closed-Loop Rollout Evaluation & Baseline Comparison

### General methodology

Test whether the trained forecasting model actually generates the behavioral concept when rolled out autoregressively from real pre-onset contexts:

1. **Prepare per-model cohorts.**
   - Reconstruct each checkpoint's own fitted preprocessing on the shared physical `EventSet`.
   - Record any model-specific exclusions and align on the common retained `event_id` set when comparing checkpoints.
2. **Generate multi-seed closed-loop rollouts (GPU, sharded).**
   - Roll out multiple stochastic seeds per event (e.g., 16 seeds) over the concept horizon plus any extra right-support frames needed by the behavior classifier.
   - Store only generated focal frames (`storage: generated`) to minimize disk I/O; keep recorded neighbors in the shared cohort.
   - Record precision (`fp32` vs. `bf16`), sampling settings, and divergence/arena-exit flags explicitly.
3. **Score trajectories separately (CPU, sharded).**
   - Reconstruct full scenes (generated focal + recorded neighbors) and run the exact same behavioral detector used in Stage 1 (JAABA or kinematic rule).
   - Run a **factual-crop audit** (compare finite-crop labels against full-video source labels) and separate `already_chasing` (left-censored), `neutral`, and `invalid`/`unscored` rollouts.
4. **Compare models and baselines on one `EventSet`.**
   - Convert both Stage 2 baselines and Stage 3 model rollouts into `Predictions` and summarize with one confusion matrix (both sample-level and event-level).
5. **Run observational sensory-outcome attribution (bridge to Stage 4).**
   - Fit video-grouped predictors from **pre-onset sensory context → model's generated outcome probability** (not factual label!), using sensory-family dropouts.
   - This identifies which pre-onset sensory channels correlate with the model's *own* behavioral decisions, prioritizing hypotheses for causal intervention.

### FlyLLM / repo instance

- **Preparation:** `preparation.prepare_cohort` / `preparation.subset_cohort` ([`behavior_experiments/preparation/prepare_cohort/README.md`](../behavior_experiments/preparation/prepare_cohort/README.md)).
- **Rollout & scoring:**
  - `evaluation.rollout` ([`behavior_experiments/evaluation/rollout/README.md`](../behavior_experiments/evaluation/rollout/README.md)) — supports `settings.storage: generated`, optional body-ellipse visual baseline (`other_flies.representation: ellipse` via [`flyllm/ellipses.py`](../flyllm/ellipses.py)), and optional activation capture.
  - `evaluation.score_rollouts` ([`behavior_experiments/evaluation/score_rollouts/README.md`](../behavior_experiments/evaluation/score_rollouts/README.md)) — decoupled CPU scoring without loading model weights.
- **Unified comparison:** `evaluation.compare` ([`behavior_experiments/evaluation/compare/README.md`](../behavior_experiments/evaluation/compare/README.md)).
- **Observational sensory attribution:** `preparation.sensory_features` + `evaluation.sensory_outcomes` ([`behavior_experiments/evaluation/sensory_outcomes/README.md`](../behavior_experiments/evaluation/sensory_outcomes/README.md)).
- **Exit criteria:** Aggregated `scoring/summary.json`, `per_rollout.csv`, `per_context.csv`, unified `comparison.csv` against Stage 2 baselines, and (optional) sensory-outcome dropout report.

---

## Stage 4: Causal Sensory / Scene Interventions

### General methodology

Observational rollouts cannot distinguish correlated cues from causal drivers. Test each reachable Stage 0 prediction by applying **counterfactual edits to the sensory input or scene** and running paired-seed closed-loop rollouts:

1. **Sample a clean, stratified event set.**
   - Draw events from the Stage 1 `EventSet` (e.g., stratified by sex/interaction type, filtered for clean pre-onset context and open-arena margin so relocated partners stay inside the arena).
   - Never select events by peeking at intervention outcomes.
2. **Verify null-intervention parity and input hygiene.**
   - Context edits should be **delta-spliced** onto cached inputs so unmodified channels are bit-identical and the null edit reproduces baseline exactly.
   - Apply **clean-arena and body-clearance guards**: skip and log any placement that pushes an animal outside the arena or causes body overlap.
   - Keep focal pose/velocity unmodified during context unless intentionally intervening on proprioception.
3. **Design structured intervention batteries with matched controls.**
   - **Channel ablations:** Remove vision vs. touch (all others vs. partner only vs. bystanders only) and dissociate initiation probability, onset latency, and bout duration.
   - **Kinematic & motion-pattern edits:** Freeze, speed-warp, delay, or replace partner trajectory with speed-matched synthetic motion (progressive vs. regressive, approach vs. retreat, constant-bearing sweep).
   - **Geometry & size tuning:** Scale target size (including sex-size controls), vary bearing and distance, test factorial combinations (size × speed, distance × bearing), and run constrained pre-onset geometry sweeps (e.g., angular width × expansion rate holding midpoint & proximity constant, with both mean-size and terminal-size controls).
   - **Synthetic & reduced stimuli:** Replace partner with area-matched visual disks (plus exact-silhouette control), overlay looming threats (with blank and stationary controls), or inject/remove brief tactile events (e.g., foreleg tap).
   - **Social context & multi-model comparison:** Freeze/warp bystanders, insert a competing rival, and run the core battery across multiple checkpoints/populations (e.g., all-fly vs. sex-specific vs. architecture variants).
4. **Always pair classifier scores with classifier-independent kinematic readouts.**
   - Behavioral classifiers (like JAABA chase) can fail or change definition when a target is frozen or moved artificially.
   - Always compute direct physical readouts alongside concept labels: actor speed, lateral speed, steering angular velocity toward partner, forward acceleration, partner off-axis bearing, circling rate, wing angle, freeze fraction, and head-vs-abdomen ratio (`DA/DP`).
5. **Aggregate and close the loop with Stage 0.**
   - Compute per-event paired differences vs. each condition's matched reference (`baseline` or `alone_real`), bootstrap 95% CIs across events/videos, and update fly-vs-model agreement (`agrees` / `partial` / `disagrees`).

### FlyLLM / repo instance

- **Primary intervention suite:** [`behavior_experiments/interventions/scene/single_event/`](../behavior_experiments/interventions/scene/single_event/README.md) — self-contained composable `ConditionSpec` library testing `pred_01`–`pred_15` from [`literature_search/PREDICTIONS.md`](../literature_search/PREDICTIONS.md) across all 7 `v6_positives` checkpoints (`models.py`, `edits.py`, `sweeps.py`, `metrics.py`, `probe.py`, `sample_events.py`, `aggregate.py`, `submit_set_lsf.sh`).
  ```bash
  # 1. Sample stratified open-arena events and slice per-model cohorts
  python -m behavior_experiments.interventions.scene.single_event.sample_events \
      --set v6_strat36 --model all-fly --strata balanced --clean-pre-onset --slice-models all
  # 2. Smoke-test one event locally
  python -m behavior_experiments.interventions.scene.single_event.probe \
      --set v6_strat36 --model all-fly --index 0 --preds pred_01 pred_04
  # 3. Submit parallel GPU array and aggregate across models
  SET=v6_strat36 MODELS="all-fly male-courtship ..." PREDS="all" \
      bash behavior_experiments/interventions/scene/single_event/submit_set_lsf.sh
  python -m behavior_experiments.interventions.scene.single_event.aggregate \
      --set v6_strat36 --all-models --extended
  ```
- **Specialized complementary workflows (use only when needed):**
  - `interventions.scene.ellipse_perturbation` ([`README`](../behavior_experiments/interventions/scene/ellipse_perturbation/README.md)): exact constrained pre-onset angular-width × expansion-rate solver (holding midpoint & proximity fixed, with terminal-size controls).
  - `interventions.scene.visual_stimuli` ([`README`](../behavior_experiments/interventions/scene/visual_stimuli/README.md)): use specifically when `mode: activation` or `both` is needed to record time-resolved internal activations to isolated synthetic looming/moving probes.
- **Note for future consolidation:** `single_event` is currently standalone (not yet registered in `registry.py` or wired to `EventSet`/`Predictions`). Add new sensory edits there rather than in legacy `perturbation/` modules; discuss with the user before reorganizing it into the registry.
- **Exit criteria:** Paired `effects.csv`, `pred_summary.csv`, `model_comparison.csv`, diagnostic plots/GIFs for sanity checking, and updated fly-vs-model agreement table.

---

## Stage 5: Internal Representation Probing & Activation Patching

### General methodology

Once Stages 3–4 establish *what* behavior the model produces and *which sensory cues* drive it, inspect **where and when inside the network** the behavioral state/decision is computed—combining correlational **probing** with causal **activation patching**.

1. **Construct rollout-verified contrast cohorts.**
   - Do not probe only on factual labels (`+1` vs. `-1`): if the model often misses positives or false-alarms on negatives, factual labels conflate the animal's behavior with the model's internal decision.
   - Build explicit cohorts from Stage 3 rollout outcomes:
     - **TP vs. TN** (model agrees with reality): cleanly separates model-predicted behavior vs. non-behavior.
     - **TP vs. FP** (model predicts behavior in both, but factual label differs): tests whether the representation encodes factual context vs. the model's upcoming action.
     - **Counterfactual pairs from Stage 4** (same event under an intervention that flips behavior vs. baseline): isolates the exact causal sensory-to-action pathway while holding actor identity and scene fixed!
2. **Capture activations cleanly in one forward pass per sample.**
   - Disable framework attention fast paths so internal layer/attention hooks are never silently bypassed.
   - Capture residual-stream layers (and optionally attention/FFN sub-blocks and embeddings) across the pre-onset context window (and optionally generated rollout steps).
   - Save compact float32/float16 activation caches with explicit validity masks and `event_id` provenance so downstream probes never re-run forward passes.
3. **Staged linear / PCA probing (correlational localization).**
   - Use the **exact video-grouped folds** from Stage 1.
   - Fit any dimensionality reduction (PCA) and scalers strictly on the **training fold only** (fit top-$k$ once per layer, then slice smaller component counts without refitting).
   - Train simple L2-regularized linear probes across **(layer × pre-onset time offset)** (and optionally component-count sweeps).
   - Report video-grouped held-out AUC / balanced accuracy, compare against Stage 2 input-feature baselines (to tell whether deep layers transform cues nonlinearly vs. merely echoing raw inputs), and check probe transfer across contexts/models.
4. **Causal activation patching & subspace steering (causal verification).**
   - Linearly decodable ≠ causally used. Verify candidate layers/times/directions with closed-loop **activation patching**:
     - **Full residual-stream swap (coarse localization):** Pick paired donor/receiver events (e.g., TP donor ↔ TN receiver, or baseline ↔ intervened counterfactual on the same event). At the decision frame (or a time window), swap the residual vector at one layer (or sub-block) at a time during the autoregressive rollout with identical seeds, and measure whether the simulated behavior flips in **both directions** (e.g., `neg → pos` and `pos → neg`).
     - **Targeted subspace / probe-direction patching or steering (fine localization):** Project along the probe direction (or top PCA/contrastive subspace) to test necessity (ablate/project out the direction) and sufficiency (add/swap only that subspace).
   - Always check **off-target side effects** during patched rollouts: divergence rate, arena exits, kinematics/speed artifacts, and whether the flip persists cleanly across the rollout horizon.

### FlyLLM / repo instance

- **Current status:** Core hook and component primitives are maintained in `behavior_experiments/core/`, while full registered probe/patch workflows are **planned for future implementation** (older circuit clustering/probing workflows were removed in commit `0d17a25`).
- **Maintained building blocks (reuse these—do not reinvent hooks):**
  - [`behavior_experiments/core/model.py`](../behavior_experiments/core/model.py): `ComponentCatalog` provides stable aliases (`embedding`, `embedding.<channel>`, `position`, `layer.<i>`, `layer.<i>.attention`, `layer.<i>.ffn.output`, `decoder`, plus any `named_modules()` path). *Check `base_transformer()` when adding non-standard architectures like flattened-decoder checkpoints.*
  - [`behavior_experiments/core/hooks.py`](../behavior_experiments/core/hooks.py):
    - `attention_slowpath()` — **required** context manager around PyTorch `TransformerEncoderLayer` forwards so hooks aren't bypassed by fused MHA fast paths.
    - `ActivationRecorder(modules)` — captures forward outputs (with optional `retain_grad`).
    - `OutputIntervention(module, transform)` — clean forward-hook primitive for patching/steering tensors at any module boundary.
  - [`behavior_experiments/core/rollout.py`](../behavior_experiments/core/rollout.py): already supports optional `ActivationRecorder` capture during closed-loop rollouts.
  - [`behavior_experiments/core/classification.py`](../behavior_experiments/core/classification.py): shared classifier & metric helpers.
  - Rollout-verified cohort selection pattern: [`concepts/start_to_walk/select_rollout_correct_events.py`](../concepts/start_to_walk/select_rollout_correct_events.py) (TP/TN and TP/FP selection).
- **Reference prototypes (read for algorithm patterns only; do not run with their hardcoded legacy paths):**
  - [`notebooks/pca_pipeline/`](../notebooks/pca_pipeline/README.md): staged 4-step pipeline (`01_sample_data` → `02_save_activations` → `03_fit_pca` train-only → `04_train_eval` sharded on LSF).
  - [`notebooks/residual_patching/full_residual_patching.py`](../notebooks/residual_patching/full_residual_patching.py): bidirectional TP ↔ TN decision-frame residual-stream patching with full autoregressive rollout readout and deterministic RNG seeding.
- **When implementing Stage 5:** Build reusable workflows under `behavior_experiments/` (e.g., `analysis/probing` and `interventions/activation/patching`, discussing exact layout with the user per `AGENTS.md`) wired to `EventSet`, video-grouped folds, `ComponentCatalog`, and `core/hooks.py`.
- **Exit criteria:** Layer × time held-out probe heatmaps (TP vs. TN and TP vs. FP or counterfactual), bidirectional causal patching flip curves with paired-seed controls, and divergence/kinematic sanity checks.

---

## Stage 6: Model Adaptation (Fine-Tuning & RL)

### General methodology

Adapt a pretrained checkpoint using supervision, preferences, or reinforcement learning to test **controllability / inducibility** (can the model be steered to reliably produce or elicit a behavioral concept, and how far must weights move?) or to build specialized policies:

1. **Explicitly declare the task role and timing.**
   - Distinguish **direct control** (adapted actor is scored, e.g., `direct_chase`) from **partner-mediated induction** (adapted partner interacts with a *frozen* focal model, and the frozen focal model is scored, e.g., `induce_walk`, `induce_chase`).
   - Fix the timing window explicitly (e.g., `onset` vs. `pre_onset`) and keep **optimization reward/loss separate from the reported Stage 1 concept metric**.
2. **Climb the adaptation ladder from simplest to most expressive:**
   - **BC (Behavioral Cloning):** Imitation warm-start / sanity baseline.
   - **SFT (Native-Action Supervised Fine-Tuning):** Train directly on positive native transitions.
   - **Conditional Adaptation:** Condition the pretrained model on desired goal/outcome labels.
   - **Matched-Context Preference Optimization (DPO):** Contrast positive trajectories against Stage 1 matched-negative trajectories from similar contexts—sharply increases concept fidelity while controlling drift from the pretrained prior.
   - **Online Interactive RL (PPO):** Closed-loop optimization when interactive feedback with a frozen partner or non-differentiable behavioral rewards is needed.
3. **Maintain strict evaluation hygiene.**
   - Lock held-out test videos before running any hyperparameter sweep; select checkpoints strictly on a separate **tuning** video split.
   - When evaluating two interacting checkpoints, preserve **each actor's own preprocessing and discretization** independently.
   - Always evaluate the adapted checkpoint side-by-side against its **pretrained prior** using Stage 3's scoring rules, and report **all failure modes** alongside target gains (arena exits / divergence, wrong-target behavior, unassigned behavior, KL/distribution drift).

### FlyLLM / repo instance

- **Registered adaptation workflows** ([`behavior_experiments/registry.py`](../behavior_experiments/registry.py)):
  - **Two-model offline SFT & matched DPO (newest, cleanest pipeline):** `interventions.model.chase_pair` (`settings.stage: sft | dpo`) with preparation entries `preparation.chase_pair_{events,model,common,smoke,select}` and decoupled evaluation `evaluation.chase_pair_{generate,score}` ([`behavior_experiments/README.md`](../behavior_experiments/README.md#two-model-chase-fine-tuning)).
  - **Single-lineage chase adaptation:** `interventions.model.chase_bc`, `chase_sft`, `chase_conditional`, `chase_dpo`, `chase_ppo` + evaluators `evaluation.chase_native`, `evaluation.chase_policy`.
  - **Walking induction:** `interventions.model.walk_bc`, `walk_ppo` + evaluator `evaluation.walk_policy`.
  - **Supporting caches:** `preparation.chase_cache`, `chase_targets`, `conditional_labels`, `matched_cache`, `walk_bc_cache`.
- **Execution:** Run through the shared CLI (`python -m behavior_experiments run --config <cfg.yaml>`); native adapters run in isolated interpreters via `inputs` and `settings.arguments`. PPO requires `pip install -e .[rl]` (Stable Baselines3 + Gymnasium).
- **Exit criteria:** Locked-test paired comparison (`prior` vs. `SFT` / `DPO` / `PPO`) with video-bootstrap CIs, stacked outcome breakdown (intended-target, wrong-target, none, invalid), and representative rollout GIFs.

---

## Adapting to a New Model or Behavior

When handed a **new trained model** (e.g., `synthrat`, mouse, or a new FlyLLM architecture) or a **new behavioral concept**, work through this checklist:

1. **New model, existing concept (e.g., a new FlyLLM checkpoint on `start_to_chase`):**
   - Stage 0: Verify `load_model`, `input_column_map`, and `ComponentCatalog` work on the checkpoint's architecture.
   - Stage 3: Run `preparation.prepare_cohort` with the new checkpoint's preprocessing on the existing `EventSet`, then `evaluation.rollout` → `evaluation.score_rollouts` → `evaluation.compare`.
   - Stage 4: Register the checkpoint in `single_event/models.py` (or equivalent), slice cohorts, run the core prediction battery, and aggregate with `--all-models`.
   - Stages 5–6: Reuse the same `EventSet` and rollout-verified contrasts.
2. **New behavioral concept (same species/model):**
   - Stage 0: Add literature definitions & channel-reachability predictions (pattern: `literature_search/`).
   - Stage 1: Create `concepts/<new_concept>/` (`config.json`, pure `definition.py`, `pipeline.py`, `DECISIONS.md` from `_template/README.md`), sweep & inspect animations, publish `EventSet` (`es-*`).
   - Stage 2: Register a `BehaviorBaseline` adapter in `behavior_experiments/baselines/behaviors/__init__.py` and run easy/hard pool sweeps.
   - Stage 3: Add concept resolver & scorer in `behavior_experiments/evaluation/scoring/profiles.py`, then reuse `evaluation.rollout`, `score_rollouts`, and `compare`.
   - Stages 4–6: Define concept-specific counterfactual edits & kinematic readouts; run probing/patching and optional adaptation.
3. **New species / non-FlyLLM APF model (e.g., `synthrat`):**
   - Supply the species' keypoint/sensory projector (equivalent to `flyllm/features.py` + `APFSensoryProjector`) and behavior detector (kinematic rule or classifier).
   - Keep Stages 0–6 contracts identical: `EventSet`, `Predictions`, video-grouped CV, paired-seed rollouts, classifier-independent kinematics, `attention_slowpath()` hooks, and locked-test adaptation.

---

## Execution, Provenance & Cluster Playbook

- **Environment:** Install editable once from repo root (`pip install -e .`; add `.[rl]` for PPO). Use the FlyLLM Python environment (`/groups/branson/home/daiy/.micromamba/envs/flyllm/bin/python`; `litkb` env for `literature_search`).
- **Standard CLI:**
  ```bash
  python -m behavior_experiments list
  python -m behavior_experiments validate --config <cfg.yaml>
  python -m behavior_experiments run --config <cfg.yaml> [--shard-index N]
  python -m behavior_experiments aggregate --config <cfg.yaml>
  python -m behavior_experiments submit --config <cfg.yaml> --scheduler lsf [--dry-run]
  ```
- **Output layout:** `artifacts/<category>/<concept>/<model>/<run>/` (shared prep in `artifacts/preparation/`). Every run records `provenance.json`, `resolved_config.json`, and `execution.json`; never write into `artifacts/historical/`.
- **Cluster discipline (LSF):**
  - Always check `https://hpc.int.janelia.org/docs/ai-agent-hints` before submitting.
  - Run a smoke test first; gate full arrays on smoke success (`bsub -w 'done(JOB_ID)'`) and gate aggregation on array completion.
  - Set `OMP_NUM_THREADS=1 MKL_NUM_THREADS=1 MPLCONFIGDIR=/tmp/apf-matplotlib` (or `/scratch/$USER/...`) in CPU workers.
  - Decouple GPU rollout generation from CPU scoring (`score_rollouts`) so GPUs never sit idle waiting on CPU JAABA feature extraction.
