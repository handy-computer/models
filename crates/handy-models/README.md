# handy-models

The curated transcribe.cpp model catalog shared by Handy, Pi Voice and
[models.handy.computer](https://models.handy.computer), for Rust. It compiles
in the same `catalog.json` as the npm package `@handy-computer/models`, at the
same version; the package's `npm run generate` writes both copies.

```rust
let catalog = handy_models::catalog();
let model = catalog.model("parakeet-unified-en-0.6b").unwrap(); // ignores case
let file = model.default_file().unwrap();
let url = model.download_url(file); // then verify file.sha256
let (best, fast, accurate) = catalog.english_picks().unwrap();
for model in catalog.curated() { /* shown by default, the only ones recommended */ }
```

`handy_models::parse(json)` reads another catalog.json (one fetched at
runtime, say) and refuses any schema but 2. Only stable fields are typed;
benchmarks and fields added later are ignored, and a role added later reads
as `Role::Other`. Recommendations for other languages need the npm package's
`recommend()`.

Until it's on crates.io, depend on a commit (or a tag, once there is one):

```toml
handy-models = { git = "https://github.com/handy-computer/models", rev = "<commit>" }
```
