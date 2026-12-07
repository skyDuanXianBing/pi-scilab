# Pi-SciLab Agent Context & Handoff Protocol

When starting a session in this workspace (especially if the user says **"OK，开始吧"** or asks to continue building the project):

1. **Read `xb-arch.md` and `ARCHITECTURE.md` immediately** before asking any questions. Everything about the lab's 41+ requirements, settled architecture decisions (on `@earendil-works/pi-coding-agent` v1.8.0), scope exclusions (no GPU cluster scheduling, no Mi Home IoT), and Phase 1–4 roadmap is recorded there.
2. **Do NOT re-ask settled questions** about research domain, WeCom integration, dual-space privacy, or self-hosted KB interface (`IKnowledgeBaseProvider`).
3. **Run the verification baseline first**:
   ```bash
   npm install
   npm run typecheck
   npm run test:e2e
   ```
4. **Check GitHub readiness (`gh auth status`)**: If the user connected GitHub in this new session and wants to push this repo, help push `pi-scilab` to their target repository cleanly; otherwise summarize that the v0.1 baseline is verified and ask which next milestone from `xb-arch.md` (`Milestone 1–4`) to execute first.
