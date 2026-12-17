## Summary
Describe the changes implemented and the affected tools or central engines.

## Verification Checklist
- [ ] `npm run verify:repo` passed (all 13 tools + version synchronization)
- [ ] `npm run verify:autodesk` passed (no proprietary CAD host binaries required on CI)
- [ ] `npm run lint` (`tsc --noEmit`) passed with 0 errors
- [ ] `npm run build` succeeded
- [ ] `npm test` (Unit + 10K-50K Excel + Mock Autodesk/AutoLISP) passed
- [ ] `CHANGELOG.md` and `version.json` updated (if release/version changed)
- [ ] No API keys, passwords, `.env` secrets, or proprietary Autodesk DLLs committed
