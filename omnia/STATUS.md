Omnia v20261212c deployed.

# Status
Omnia is live at /omnia/ — rebuild of Study Hub + Knowledge Base.

# What works
- Sections: Methodology, QRM/MSD1, Dissertation, SJ conceptual work, PhD, Imported chats — all with contextual groups, add your own sections/groups at any time
- Every document gets a docno (OMN-001 …), doctype, auto-populated Harvard reference, tags, groups, series, links to other docnos
- Upload modal with doc-type selector + read-aloud tick box (produces speech on upload if text extracts cleanly)
- Paste-as-document for unlimited journals
- Centred reader overlay: doc view with wide margins for annotation context, Notes & Journals tab, Summary tab (paste AI bullets here), Details tab (edit all metadata), back button everywhere
- Read aloud per doc: client-side pdf.js text extraction → Web Speech, marks doc as spoken, stop button in header
- Full-text search across extracted text, titles, notes, summaries (🔍 button, bottom-left)
- .md export with YAML front matter (docno, Harvard ref, doctype, tags, groups, series, links)
- Visible error banners — no more silent fetch failures; data saved locally even when the worker is unreachable
- One-click legacy import pulls everything across from the old Study Hub localStorage (find it via 🔍 → "Import from Study Hub" once wired, or run OMN.importLegacy() in the console)

# What is NOT done (known, not hidden)
- Moodle week-population — needs an auth flow against learn.gold.ac.uk; genuinely blocked, not silently skipped
- Freehand / Excalidraw annotation layer on docs — next chunk
- Google Drive backup copies with Harvard ref in filename — next chunk; R2 is the primary store now
- AI summaries are paste-your-own for now (no server-side summarisation endpoint exists on the worker yet)
- Debate Society rebuild — untouched, as you specified, and yes it deserves a better name than the one it has

# Rollback
Single command: `git revert 79800de..HEAD` undoes the whole rebuild.
