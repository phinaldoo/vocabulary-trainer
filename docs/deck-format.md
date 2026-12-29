# Deck imports

Administrators can import a complete shared deck from **Admin → Import deck**.
The JSON document is validated before any catalogue data changes, and the
import runs in one database transaction.

```json
{
  "schemaVersion": 1,
  "id": "synthetic-demo",
  "version": 1,
  "title": "Synthetic import demo",
  "description": "Optional description",
  "front": {
    "label": "Prompt",
    "language": "zxx",
    "matcher": "generic-v1"
  },
  "back": {
    "label": "Answer",
    "language": "zxx",
    "matcher": "generic-v1"
  },
  "sections": [
    { "id": "generated-samples", "title": "Generated samples", "order": 1 }
  ],
  "cards": [
    {
      "id": "nuvexa-47",
      "section": "generated-samples",
      "order": 1,
      "front": { "text": "nuvexa-47", "answers": [] },
      "back": { "text": "qarilo-82", "answers": [] },
      "metadata": { "kind": "synthetic" }
    }
  ]
}
```

## Import rules

- `id` is the permanent deck slug. Section and card `id` values are permanent
  keys inside that deck. Keep all three stable across versions.
- `version` must increase when content changes. Importing the exact same file is
  idempotent; different content with the same version is rejected.
- Section `order` values must be unique within the deck. Card `order` values must
  be unique within their section, so numbering may restart in every section.
  Cards without a section form a separate group.
- If no card `order` repeats anywhere in the deck, the values are stored as
  written. Otherwise the importer numbers all cards consecutively by section
  order, then card order, placing unsectioned cards last. Adding a card in
  the middle can then change which
  direction later cards use in mixed study; deck-wide unique values avoid this.
- The optional `license` and `attribution` fields describe deck content rights.
- A card may omit `section` or set it to `null`.
- Cards missing from a newer manifest are archived, not deleted. Existing study
  history and frozen sessions therefore remain valid.
- A newly imported deck is a draft. Review it in the admin UI, then publish it
  to make it visible to every user.
- The maximum import size is 10 MiB and one manifest can contain up to 100,000
  cards.

## Answer matching

Each side declares one matcher:

- `generic-v1`: Unicode-aware, case-insensitive exact matching after punctuation
  and whitespace normalization. Put accepted alternatives in `answers`.
  For Spanish answers (`es` or a regional tag such as `es-MX`), learners can
  omit acute accents and the dots on `ü`. For example, `como estas` counts
  for `¿Cómo estás?`. Misplaced accents and spelling changes still count as
  mistakes, and `ñ` remains distinct from `n`. The solution keeps its spelling.
- `german-v1`: German dictionary-form matching with article, parenthesis, and
  common keyboard-spelling handling. All comma-/semicolon-separated meanings and
  separate utterances are required, in any order. Slash variants remain alternatives;
  parenthetical content, articles, punctuation, and extra whitespace are optional.
  Word boundaries are still required. Incomplete answers report missing meanings.
  Explicit `answers` entries remain alternative complete answer specifications;
  do not use them to list individual meanings of a multi-meaning answer.
- `latin-v1`: Latin principal-part and construction matching used by migrated
  legacy decks.

- `latin-principal-parts-v1`: requires every listed Latin form in its original
  order, using the same normalization as `generic-v1`. Punctuation, parentheses,
  and missing-form dashes may be omitted, but parenthesized forms are required.
  Decks with this front matcher appear on the Special verbs page.

Language values are BCP 47-style tags such as `en`, `de`, `la`, or `pt-BR`.
Metadata is an arbitrary JSON object shown as supplemental card information.

See the [complete JSON example](../examples/synthetic-demo.json).

## Vocabulary details

Use these optional text fields inside each card's `metadata`, in display order:
`gender`, `part_of_speech`, `additional_info`, `additional_info_2`.
For example:

```json
"metadata": {
  "gender": "f.",
  "part_of_speech": "noun",
  "additional_info": "First declension",
  "additional_info_2": "Example or memory aid"
}
```

The administrator card editor provides a separate input for each field. Learners see
all populated fields on catalogue cards, in details, and during both study modes.
Missing fields are omitted. Existing `genus`, `partOfSpeech`, `wortart`, `info`,
`note`, `zusatzinformation`, and `zusatzinformation2` keys remain readable; editing
saves the four canonical keys. Other metadata is preserved in the advanced JSON field.

## Bundled decks

To publish decks on first start, place JSON manifests in `data/decks/` before
building. The startup job skips existing deck IDs so restarts preserve admin edits.

## Latin verb CSV

In **Special verbs**, administrators can upload a CSV, review the preview, and
select **Import and publish**. These collections appear separately from ordinary
decks. Each learner has independent progress in both directions.

Use five columns in order — infinitive, first-person present, first-person
perfect, supine or fourth form, and German meaning. Use `-` for a missing
perfect or fourth form.

```csv
amare;amo;amavi;amatum;lieben
```

- Upload up to 2,000 verbs in a file of at most 1 MB. Use UTF-8 (with or without
  a BOM) or Windows-1252 and separate fields with semicolons, tabs, or commas.
  Quote fields containing the separator.
- A header row, blank lines, and single-cell group headings such as `u-Perfekt`
  are optional. Repeated headings merge.
- The importer skips identical rows. Invalid rows and conflicting entries for
  the same infinitive block the import. Use the reported line numbers to fix them.
- Uploading the same normalized content again preserves edits, publication
  status, and progress. Changed content creates a separate collection. To update
  the existing collection, edit it in **Admin**.
