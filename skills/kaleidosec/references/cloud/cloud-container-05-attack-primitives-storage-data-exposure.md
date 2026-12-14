# Cloud, Container, Kubernetes, And SaaS Operations: Storage & Data Exposure

> Apply [../module-continuity.md](../module-continuity.md). Inherit the engagement, parent path, current capability, evidence, authorization profile, and module stack.

## The judgement

A storage finding is "public **read**" or "public **write**". They are not the same test and not the same
risk class:

- **Read probe** (list or fetch) is bounded validation — L1/L2, proceed.
- **Write probe** (upload, overwrite, delete) changes the target's data. It is class 4/5 in §0: ask the
  human per event, with the exact object key and the cleanup plan. Never "just check if upload works".
- **Attribution first**: a bucket is in scope only if it belongs to the target. A name match is not
  ownership; confirm via the object contents, the owning account, or the client's asset list.

Stop when the bucket is in scope but empty of sensitive objects, or when attribution cannot be
established — park with "ownership unconfirmed", do not enumerate further.

## What to look for inside an exposed bucket

The value is not the listing, it is the object class:

| Object class | Why it matters |
|---|---|
| `*.tfstate` | full infrastructure config, often with secrets |
| `.env`, `.env.*` | credentials |
| `*.pem`, `*.ppk`, `id_rsa`, `authorized_keys` | private keys |
| `*.sql`, `*.dump`, `*.bak`, `*.mdb` | database backups |
| `kubeconfig`, `.kube/config` | cluster credentials |
| `cloudformation/*`, `cfn/*` | templates with parameters |
| `*.log` | tokens in query strings |
| `credentials`, `credentials.csv` | cloud credential exports |

## Naming patterns worth trying

Most exposed buckets are named after the company or product, not randomly:

```
<company>-backup   <company>-data     <company>-logs    <company>-static
<company>-dev      <company>-terraform <company>-cloudformation
<product>-media    <product>-uploads  <product>-export  <product>-cdn
```

Derive the tokens from the target's domain, certificates, JS bundles and error pages rather than
guessing blindly; a guessed name that resolves is a lead, not yet a finding.

## Reading the result

- Listing returns objects → record the object classes and the smallest object that proves exposure;
  do not download the dump.
- 403 on list but 200 on a known object key → still an exposure; the proof is the object, not the index.
- 200 on everything including a random name → wildcard/CDN behaviour, not a bucket. Test with a clearly
  nonexistent key before concluding.

---

## Card Exit

Classify the result, update evidence and attempted methods, record capability or risk changes, identify affected paths, and apply the return contract in [../module-continuity.md](../module-continuity.md).
