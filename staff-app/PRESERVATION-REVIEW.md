# Original TMC dashboard comparison

The comparison ran locally in Chrome against both supplied files and the corresponding staff routes, using mock staff identities. The original HTML and captured dashboard images stayed local. External requests were blocked during the comparison.

| Original file | Top-level views | Matching desktop and mobile screenshots | Matching browser states |
| --- | ---: | ---: | ---: |
| Dashboard TMC.html | 5 | 10 | 712 |
| Dashboard_TMC_Gabungan.html | 2 | 4 | 302 |

The authenticated routes returned both files byte-for-byte before any publish. The screenshot comparison used the same 1,366 px and 390 px widths on both sides. Checks included the Subpenyelidikan and Rekrutmen panels and the newer iFOBT, Retina and DEXA panels. The browser state comparison covered research project and file views, expanded rows and notes, search, pagination, representative year and scope selections, recruitment filters and controls, and combinations of the project, year, measure, chart and month selections in the newer views. It compared the rendered markup, including links, chart labels and tooltip text. Linked Google files require their own access and were not opened.

## Existing issue and scope

- Both supplied files produce Chrome's `Identifier 'top' has already been declared` error inside the recruitment script. It prevents the original JS-driven recruitment controls from initializing. The protected copies reproduce the original behavior and keep the original static charts and records.
- Neither original declares separate required asset files. No missing companion assets were identified. The staff app authenticates the documents, relative assets listed in its manifest, and editor previews on every request.
- The staff toolbar adds document switching, editor access and sign-out outside the original frame. The original files, headings, charts and notes are preserved inside the frame.
- A local test against the actual DEXA file changed one test figure through a saved draft. The current viewer response stayed byte-identical until publishing. The resulting document differed only at the bound annual JSON. Restoring version 0 and publishing returned the exact original bytes. DEXA is the only verified editable source binding in this handoff. All other original views are preserved for viewing and their field mappings are pending.
- This comparison used local mock sign-in. The real dashboard requires the approved UKM host, access configuration and source approval. The public Vercel demo uses fictional figures.
