# Public Trust documents

Only upload documents explicitly approved for public website publication.

## Homepage document links

- `registration.pdf` — upload the original digitally signed Certificate of Registered Document to this exact path. Preserve the original PDF bytes so the registrar's embedded digital signature remains verifiable.
- `trust-deed.pdf` — do not upload the 32-page source scan as-is. It includes personal identity documents, private contact/address details and beneficiary information. A separate public/redacted copy is required.
- `80g-12a.pdf` — upload only if a valid 12A/80G certificate has actually been issued and approved for public publication. A Trust PAN card is not a 12A/80G certificate.

The staging build copies only the approved `pdf/registration.pdf` file into `dist/pdf/`. The SEO audit checks the linked PDFs and reports any missing files.