# Changelog

All notable changes to this project are documented here, generated automatically from the [Conventional Commits](https://www.conventionalcommits.org/) by [semantic-release](https://github.com/semantic-release/semantic-release).

## [7.16.24](https://github.com/maxgfr/ultraindex/compare/v7.16.23...v7.16.24) (2027-01-01)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([0788176](https://github.com/maxgfr/ultraindex/commit/07881762885e3f4b7003d690cde43f33364d8a89))

## [7.16.23](https://github.com/maxgfr/ultraindex/compare/v7.16.22...v7.16.23) (2026-12-28)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([4e104f7](https://github.com/maxgfr/ultraindex/commit/4e104f7be2e3aedcd25fa9645f521d31faecb80e))

## [7.16.22](https://github.com/maxgfr/ultraindex/compare/v7.16.21...v7.16.22) (2026-12-25)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([cdfb82d](https://github.com/maxgfr/ultraindex/commit/cdfb82d8076098b50f3c75efd220a2454178a852))

## [7.16.21](https://github.com/maxgfr/ultraindex/compare/v7.16.20...v7.16.21) (2026-12-24)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([9aee9bf](https://github.com/maxgfr/ultraindex/commit/9aee9bff471bf3f2f190812806b64f464ba0c241))

## [7.16.20](https://github.com/maxgfr/ultraindex/compare/v7.16.19...v7.16.20) (2026-12-24)


### Bug Fixes

* **build:** never call an index fresh after a build that was cut short ([c81cb75](https://github.com/maxgfr/ultraindex/commit/c81cb754613e5306f1e8081a81eb2f5f1eecdd33))
* **build:** write and read a cache.json longer than a string can be ([6f53512](https://github.com/maxgfr/ultraindex/commit/6f535122d408821ce1270c0bd32d4d10e78a66f7))
* **check:** ask one verdict for each occurrence of a claim ([0e37d28](https://github.com/maxgfr/ultraindex/commit/0e37d289c23bd1c1d2af46913b459bf56279d89c))
* **check:** let no source the answer does not cite support its claim ([1ac1db7](https://github.com/maxgfr/ultraindex/commit/1ac1db7451a28165a48976c99fd57bd5f08b3448))
* **check:** void the verdict of an edited claim in a large answer too ([c1b0bf1](https://github.com/maxgfr/ultraindex/commit/c1b0bf172dadf4971d0bf385f5967f72516c4231))
* **cite:** read the same code spans in the gate and in the worklist ([47f2e0e](https://github.com/maxgfr/ultraindex/commit/47f2e0e56d47a86bd3cb7834d3a6d80cde79a2aa))
* **entries:** carry the prose of a renamed package whose __init__.py is empty ([de29a84](https://github.com/maxgfr/ultraindex/commit/de29a841d7e8fdec00e034830a3da1d0477bae10))
* **entries:** give the prose of a renamed module to the module, not to a copy ([c641849](https://github.com/maxgfr/ultraindex/commit/c641849ee8fae8cc38606818465fffa74d2a8b0b))
* **entries:** keep stale prose stale when a rename renames its regions ([bf047a1](https://github.com/maxgfr/ultraindex/commit/bf047a1bfb020959519add6af2f9d00d2d2b9c4c))
* **verify:** ask no excerpt of a bracket the gate reads as prose ([844268d](https://github.com/maxgfr/ultraindex/commit/844268daca6ac336d3bbc89020c0c87f110dcde7))
* **verify:** keep in the claim an identifier that a wrapped line holds alone ([dd88a1a](https://github.com/maxgfr/ultraindex/commit/dd88a1a842b9def89b7b7ff5db78a5e87f7b008b))
* **verify:** take no blank lines for evidence, however long ([55a6b66](https://github.com/maxgfr/ultraindex/commit/55a6b660c95cc8e112597c7bdd6d0fc1c42d7218))
* **verify:** void the verdict when the end of a long claim changes ([c847c44](https://github.com/maxgfr/ultraindex/commit/c847c4413a74469467ef91e088753f1b6075134d))


### Performance Improvements

* **delta:** start no git process for each staged file ([336fee1](https://github.com/maxgfr/ultraindex/commit/336fee1519af9edd3043a80203ef92175d8a4550))
* **entries:** compare a renamed module only with those that share a file ([b14093e](https://github.com/maxgfr/ultraindex/commit/b14093e7d1d91d3c678a3f709a97deb3b9a91c05))
* **find:** read the module links once per query ([dd4909d](https://github.com/maxgfr/ultraindex/commit/dd4909d35cb550f40f4d4b4c18f60c83af993108))

## [7.16.19](https://github.com/maxgfr/ultraindex/compare/v7.16.18...v7.16.19) (2026-12-24)


### Bug Fixes

* **verify:** read "1)" as a list item, so each item is its own claim ([fc11d6a](https://github.com/maxgfr/ultraindex/commit/fc11d6a76c760244f66f19808f2c11fb956fecf9))
* **verify:** void a verdict on a whole file when a line past its head changes ([14b56e9](https://github.com/maxgfr/ultraindex/commit/14b56e94b2b403761fce86ad73ea592a920a62c3))

## [7.16.18](https://github.com/maxgfr/ultraindex/compare/v7.16.17...v7.16.18) (2026-12-24)


### Bug Fixes

* **build:** do not take someone's graph.json for an index ([d322b20](https://github.com/maxgfr/ultraindex/commit/d322b20da2986fb49ea8c757696723dc36a5db3c))
* **check:** follow a copied index whose neighbours are all under docs ([92c3bf9](https://github.com/maxgfr/ultraindex/commit/92c3bf96d45ed7de944c56fcb131f42af7653310))
* **delta:** do not name symbols from the lines of a partly staged file ([8c4cc24](https://github.com/maxgfr/ultraindex/commit/8c4cc24758fd99db4968467be3448db387ffde3b))
* **delta:** fail when git cannot read the changes ([fa70fdc](https://github.com/maxgfr/ultraindex/commit/fa70fdcc36eb4d8baebe19e4298ed4d9bb9740b6))
* **merge:** keep a migrated region whose new key is taken ([b47bad4](https://github.com/maxgfr/ultraindex/commit/b47bad4a031e4bf8e0846eb974391155c4992a10))
* **symbols:** look up a name that every object has ([ccb6a89](https://github.com/maxgfr/ultraindex/commit/ccb6a892820a58457de11ac6129ca800d7b943ac))
* **verify:** do not leave ok in VERIFY.json when --complete fails ([3c3479a](https://github.com/maxgfr/ultraindex/commit/3c3479a220b9483e31d7bc0de94e1d0e0d48fb5f))
* **verify:** put up for a verdict every claim the citation gate counts ([6946a18](https://github.com/maxgfr/ultraindex/commit/6946a1845ae1d54de0e44c683f9f5d6fef9674f5))
* **verify:** read an excerpt in the encoding of its file ([2741a27](https://github.com/maxgfr/ultraindex/commit/2741a27feda1009473b71478ead4632b4332525c))
* **verify:** replace only a file with the whole worklist title ([f3fc6c0](https://github.com/maxgfr/ultraindex/commit/f3fc6c0d7d6bf0683618b59be0a0e298966a5ad5))

## [7.16.17](https://github.com/maxgfr/ultraindex/compare/v7.16.16...v7.16.17) (2026-12-23)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([aaa0ff6](https://github.com/maxgfr/ultraindex/commit/aaa0ff65aa855df0d4308bd7b21da14567cca1f5))

## [7.16.16](https://github.com/maxgfr/ultraindex/compare/v7.16.15...v7.16.16) (2026-12-22)


### Bug Fixes

* replace only what the tool wrote, and verify only what was judged ([e2ea41c](https://github.com/maxgfr/ultraindex/commit/e2ea41cc2b5bb4d08c406fffd5c7a54eb40503bf))

## [7.16.15](https://github.com/maxgfr/ultraindex/compare/v7.16.14...v7.16.15) (2026-12-22)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([c351df4](https://github.com/maxgfr/ultraindex/commit/c351df40a2eeb70f67c9fe66f650fb011f3889b9))

## [7.16.14](https://github.com/maxgfr/ultraindex/compare/v7.16.13...v7.16.14) (2026-12-22)


### Bug Fixes

* **check:** advise --full-hash when the build cache hides an edit ([4aef62a](https://github.com/maxgfr/ultraindex/commit/4aef62a8fa4fa72aca523ae42e7a1f8499af4d7a))
* never report a partial or outdated index as complete ([d4cdc68](https://github.com/maxgfr/ultraindex/commit/d4cdc686205e6cebbad099f00df46426260a26fc))

## [7.16.13](https://github.com/maxgfr/ultraindex/compare/v7.16.12...v7.16.13) (2026-12-21)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([23f747a](https://github.com/maxgfr/ultraindex/commit/23f747ac139074a18a059855cea0972a2c12e861))

## [7.16.12](https://github.com/maxgfr/ultraindex/compare/v7.16.11...v7.16.12) (2026-12-15)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([b4cca3b](https://github.com/maxgfr/ultraindex/commit/b4cca3bba2499a95688643f7083762fee0530649))

## [7.16.11](https://github.com/maxgfr/ultraindex/compare/v7.16.10...v7.16.11) (2026-12-11)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([e57f0c0](https://github.com/maxgfr/ultraindex/commit/e57f0c086f792677c6dbf8e8fb6447716700d4cf))

## [7.16.10](https://github.com/maxgfr/ultraindex/compare/v7.16.9...v7.16.10) (2026-12-09)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([e204895](https://github.com/maxgfr/ultraindex/commit/e2048957652cd89a430bfb7e932d7cc5eccc9292))

## [7.16.9](https://github.com/maxgfr/ultraindex/compare/v7.16.8...v7.16.9) (2026-12-07)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([6346c1a](https://github.com/maxgfr/ultraindex/commit/6346c1a66a4936131ded6e92748306841a19daaf))

## [7.16.8](https://github.com/maxgfr/ultraindex/compare/v7.16.7...v7.16.8) (2026-12-04)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([30a65fc](https://github.com/maxgfr/ultraindex/commit/30a65fcd34d2c6bc7997e5b299d4610d91694e92))

## [7.16.7](https://github.com/maxgfr/ultraindex/compare/v7.16.6...v7.16.7) (2026-12-03)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([6d79902](https://github.com/maxgfr/ultraindex/commit/6d799023fa7d4704b4b8fb5d4ba667eda1b4b63c))

## [7.16.6](https://github.com/maxgfr/ultraindex/compare/v7.16.5...v7.16.6) (2026-12-02)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([54f721f](https://github.com/maxgfr/ultraindex/commit/54f721fa9f65d79082ff97403158044ab346f823))

## [7.16.5](https://github.com/maxgfr/ultraindex/compare/v7.16.4...v7.16.5) (2026-11-30)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([05dfbc2](https://github.com/maxgfr/ultraindex/commit/05dfbc270037ad70856a7578eb6748f75e7041b2))

## [7.16.4](https://github.com/maxgfr/ultraindex/compare/v7.16.3...v7.16.4) (2026-11-27)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([c1af073](https://github.com/maxgfr/ultraindex/commit/c1af07308935c8c8179342eb133096f5b9f16a71))

## [7.16.3](https://github.com/maxgfr/ultraindex/compare/v7.16.2...v7.16.3) (2026-11-27)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([0e78e35](https://github.com/maxgfr/ultraindex/commit/0e78e35d89175643a4af9d003533cfc3bb3a8130))

## [7.16.2](https://github.com/maxgfr/ultraindex/compare/v7.16.1...v7.16.2) (2026-11-26)


### Bug Fixes

* **build:** gitignore the index's regenerable artifacts ([51870a5](https://github.com/maxgfr/ultraindex/commit/51870a5844d0180cffd32b5f6e5ecdf356725598)), closes [#24](https://github.com/maxgfr/ultraindex/issues/24)

## [7.16.1](https://github.com/maxgfr/ultraindex/compare/v7.16.0...v7.16.1) (2026-11-26)


### Bug Fixes

* **symbols:** separate bound call sites from name mentions ([398b91e](https://github.com/maxgfr/ultraindex/commit/398b91ed7d6f2f4dd16c75ce57616864fe5ef8bf)), closes [#23](https://github.com/maxgfr/ultraindex/issues/23)

# [7.16.0](https://github.com/maxgfr/ultraindex/compare/v7.15.0...v7.16.0) (2026-11-26)


### Features

* **find:** rank with the engine's body search too ([7ef85c6](https://github.com/maxgfr/ultraindex/commit/7ef85c63f4ca71166d3ba808dfe25106d639f38f)), closes [#22](https://github.com/maxgfr/ultraindex/issues/22)

# [7.15.0](https://github.com/maxgfr/ultraindex/compare/v7.14.2...v7.15.0) (2026-11-26)


### Features

* **find:** bridge questions in any language with --terms ([ee0333e](https://github.com/maxgfr/ultraindex/commit/ee0333ee86a868d8e913a16bd482b2786779366c)), closes [#21](https://github.com/maxgfr/ultraindex/issues/21)

## [7.14.2](https://github.com/maxgfr/ultraindex/compare/v7.14.1...v7.14.2) (2026-11-26)


### Bug Fixes

* **lib:** announce ultraindex's own ENGINE_VERSION in engine.mjs ([2741d5f](https://github.com/maxgfr/ultraindex/commit/2741d5ffac7a8eca3122c8d0a525f7830ff44eab)), closes [#20](https://github.com/maxgfr/ultraindex/issues/20)

## [7.14.1](https://github.com/maxgfr/ultraindex/compare/v7.14.0...v7.14.1) (2026-11-26)


### Bug Fixes

* **mcp:** pull tree-sitter grammars on first build ([f65fe4c](https://github.com/maxgfr/ultraindex/commit/f65fe4c4d32d82770a543c92062f04b387777dd4)), closes [#19](https://github.com/maxgfr/ultraindex/issues/19)

# [7.14.0](https://github.com/maxgfr/ultraindex/compare/v7.13.15...v7.14.0) (2026-11-26)


### Features

* ship a vendorable library entry (scripts/engine.mjs) ([077fe06](https://github.com/maxgfr/ultraindex/commit/077fe0608f20453c1ad21af349dbbb31e9b1eb17)), closes [#18](https://github.com/maxgfr/ultraindex/issues/18)

## [7.13.15](https://github.com/maxgfr/ultraindex/compare/v7.13.14...v7.13.15) (2026-11-20)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([a8418ee](https://github.com/maxgfr/ultraindex/commit/a8418ee4d5675d17d2a11db10f7d5524087e59cb))

## [7.13.14](https://github.com/maxgfr/ultraindex/compare/v7.13.13...v7.13.14) (2026-11-19)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([32538f3](https://github.com/maxgfr/ultraindex/commit/32538f34d9caf062486b9449eab30417d6bd761a))

## [7.13.13](https://github.com/maxgfr/ultraindex/compare/v7.13.12...v7.13.13) (2026-11-16)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([dc914d4](https://github.com/maxgfr/ultraindex/commit/dc914d43c50ee2ceac76d3dfa80af4fadef8a132))

## [7.13.12](https://github.com/maxgfr/ultraindex/compare/v7.13.11...v7.13.12) (2026-11-14)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([e011804](https://github.com/maxgfr/ultraindex/commit/e01180414289497389ee4939d82810de67c452f7))

## [7.13.11](https://github.com/maxgfr/ultraindex/compare/v7.13.10...v7.13.11) (2026-11-13)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([34e0698](https://github.com/maxgfr/ultraindex/commit/34e069857da2d00003ca9dbebcab614d7450a10a))

## [7.13.10](https://github.com/maxgfr/ultraindex/compare/v7.13.9...v7.13.10) (2026-11-12)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([c1473fb](https://github.com/maxgfr/ultraindex/commit/c1473fb87635f7c53e1416adc33904817dda8103))

## [7.13.9](https://github.com/maxgfr/ultraindex/compare/v7.13.8...v7.13.9) (2026-11-11)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([fa2755b](https://github.com/maxgfr/ultraindex/commit/fa2755b264d74761c27bd28f4500bcd4bf709e88))

## [7.13.8](https://github.com/maxgfr/ultraindex/compare/v7.13.7...v7.13.8) (2026-11-11)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([9e27551](https://github.com/maxgfr/ultraindex/commit/9e275519d3cacc925c654cf9a08c63d52d0598e4))

## [7.13.7](https://github.com/maxgfr/ultraindex/compare/v7.13.6...v7.13.7) (2026-11-09)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([289377f](https://github.com/maxgfr/ultraindex/commit/289377fe0bc2c2ec8d527781f08218d1c283b4e7))

## [7.13.6](https://github.com/maxgfr/ultraindex/compare/v7.13.5...v7.13.6) (2026-11-08)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([925e975](https://github.com/maxgfr/ultraindex/commit/925e975ac7097d5042deb52507e83cdbe7ae9345))

## [7.13.5](https://github.com/maxgfr/ultraindex/compare/v7.13.4...v7.13.5) (2026-10-31)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([df1a489](https://github.com/maxgfr/ultraindex/commit/df1a489632fc61ab68b344d244a4bfcff6e7384d))

## [7.13.4](https://github.com/maxgfr/ultraindex/compare/v7.13.3...v7.13.4) (2026-10-30)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([644ca95](https://github.com/maxgfr/ultraindex/commit/644ca95d4da10a327eb3f592ac358d4afa7c77d6))

## [7.13.3](https://github.com/maxgfr/ultraindex/compare/v7.13.2...v7.13.3) (2026-10-27)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([3cd8414](https://github.com/maxgfr/ultraindex/commit/3cd8414321728cc620fe0ebed140bd583e92979f))

## [7.13.2](https://github.com/maxgfr/ultraindex/compare/v7.13.1...v7.13.2) (2026-10-25)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([b2ce6d5](https://github.com/maxgfr/ultraindex/commit/b2ce6d50e73ae2f3aed56d38085858277e763235))

## [7.13.1](https://github.com/maxgfr/ultraindex/compare/v7.13.0...v7.13.1) (2026-10-21)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([a337714](https://github.com/maxgfr/ultraindex/commit/a33771487f1686feab045cc9b4fed4105042862b))

# [7.13.0](https://github.com/maxgfr/ultraindex/compare/v7.12.4...v7.13.0) (2026-10-20)


### Features

* make orchestration and MCP hints agent-neutral ([#12](https://github.com/maxgfr/ultraindex/issues/12)) ([efd5054](https://github.com/maxgfr/ultraindex/commit/efd5054fe441955ed3bb4b589c1af94a6919cac5))

## [7.12.4](https://github.com/maxgfr/ultraindex/compare/v7.12.3...v7.12.4) (2026-10-19)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([6b24d3d](https://github.com/maxgfr/ultraindex/commit/6b24d3df78a44f8336a03048387b7f98229eec6d))

## [7.12.3](https://github.com/maxgfr/ultraindex/compare/v7.12.2...v7.12.3) (2026-10-13)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([7ff8ef4](https://github.com/maxgfr/ultraindex/commit/7ff8ef4b80659e83acae5cbf3224470d0368baa3))

## [7.12.2](https://github.com/maxgfr/ultraindex/compare/v7.12.1...v7.12.2) (2026-10-12)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([b4caf65](https://github.com/maxgfr/ultraindex/commit/b4caf659762268f3f3c50a78037dda0fdb49733f))

## [7.12.1](https://github.com/maxgfr/ultraindex/compare/v7.12.0...v7.12.1) (2026-10-09)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([0a8a02f](https://github.com/maxgfr/ultraindex/commit/0a8a02fbaa26b047a1ef5878de3507eacb76f81a))

# [7.12.0](https://github.com/maxgfr/ultraindex/compare/v7.11.14...v7.12.0) (2026-10-08)


### Features

* **skill:** let the agent invoke ultraindex on request ([fb154ba](https://github.com/maxgfr/ultraindex/commit/fb154ba0702c384d2101fe259d91d0f4c35965f8))

## [7.11.14](https://github.com/maxgfr/ultraindex/compare/v7.11.13...v7.11.14) (2026-10-05)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([c971842](https://github.com/maxgfr/ultraindex/commit/c971842c3f7447c9e552d440df2ee6892233b2ec))

## [7.11.13](https://github.com/maxgfr/ultraindex/compare/v7.11.12...v7.11.13) (2026-10-03)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([36b8559](https://github.com/maxgfr/ultraindex/commit/36b8559cfb64dc333245bac76afdafdac3fa54e7))

## [7.11.12](https://github.com/maxgfr/ultraindex/compare/v7.11.11...v7.11.12) (2026-10-02)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([afbb47d](https://github.com/maxgfr/ultraindex/commit/afbb47dc3d3a96beca2a77fd23236be3cbd6a763))

## [7.11.11](https://github.com/maxgfr/ultraindex/compare/v7.11.10...v7.11.11) (2026-10-01)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([b40197d](https://github.com/maxgfr/ultraindex/commit/b40197d1cdb21cd0333a732c39826053f38e1844))

## [7.11.10](https://github.com/maxgfr/ultraindex/compare/v7.11.9...v7.11.10) (2026-09-30)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([69e6634](https://github.com/maxgfr/ultraindex/commit/69e6634aa0d280aaa4acc8882a7ecbda4c604525))

## [7.11.9](https://github.com/maxgfr/ultraindex/compare/v7.11.8...v7.11.9) (2026-09-30)


### Bug Fixes

* **engine:** update codeindex to v2.31.0 ([9674354](https://github.com/maxgfr/ultraindex/commit/96743545860a95aad0edda7f696535b5dc98ef0b))

## [7.11.8](https://github.com/maxgfr/ultraindex/compare/v7.11.7...v7.11.8) (2026-09-28)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([9d4f913](https://github.com/maxgfr/ultraindex/commit/9d4f9136b3c861c65d18bfe99c3f439e0f2f0c89))

## [7.11.7](https://github.com/maxgfr/ultraindex/compare/v7.11.6...v7.11.7) (2026-09-14)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([68ff132](https://github.com/maxgfr/ultraindex/commit/68ff132c7f61312030a64f4743d6a038bf51ebae))

## [7.11.6](https://github.com/maxgfr/ultraindex/compare/v7.11.5...v7.11.6) (2026-09-13)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([27235a3](https://github.com/maxgfr/ultraindex/commit/27235a35728735ced70d88d517f11bd1884a3e77))

## [7.11.5](https://github.com/maxgfr/ultraindex/compare/v7.11.4...v7.11.5) (2026-09-10)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([572fcbd](https://github.com/maxgfr/ultraindex/commit/572fcbde191cf034954ff29107fcb30fdc85403f))

## [7.11.4](https://github.com/maxgfr/ultraindex/compare/v7.11.3...v7.11.4) (2026-09-09)


### Bug Fixes

* **skills:** preserve manual invocation across agent hosts ([7a1b2d3](https://github.com/maxgfr/ultraindex/commit/7a1b2d3bc52670823492e88a98ebdb9e39d5bd81))

## [7.11.3](https://github.com/maxgfr/ultraindex/compare/v7.11.2...v7.11.3) (2026-09-09)


### Bug Fixes

* attribute module summary excerpts and verify measurement labels ([d5a95bc](https://github.com/maxgfr/ultraindex/commit/d5a95bc3ec7a94070900a6f43c243971d294700a))
* distinguish token estimates from measured agent savings ([bdf6058](https://github.com/maxgfr/ultraindex/commit/bdf605855f5a89fd9781643595e95eef1a5e3ba5))
* **engine:** update shared engines and maintenance tool ([50ce22d](https://github.com/maxgfr/ultraindex/commit/50ce22d3e3e5a59575f03639693c80aeacbaf4ce))

## [7.11.3](https://github.com/maxgfr/ultraindex/compare/v7.11.2...v7.11.3) (2026-09-09)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([50ce22d](https://github.com/maxgfr/ultraindex/commit/50ce22d3e3e5a59575f03639693c80aeacbaf4ce))

## [7.11.2](https://github.com/maxgfr/ultraindex/compare/v7.11.1...v7.11.2) (2026-09-08)


### Bug Fixes

* **engine:** separate workflow maintenance from automatic repins ([9f28f97](https://github.com/maxgfr/ultraindex/commit/9f28f9720ac2e7a8022bb1009de9062fa4f4e6be))

## [7.11.1](https://github.com/maxgfr/ultraindex/compare/v7.11.0...v7.11.1) (2026-09-08)


### Bug Fixes

* **engine:** unify pins, repins and shared engine adapters ([4702f00](https://github.com/maxgfr/ultraindex/commit/4702f00e1f76a99f18c392ebe154f0d74af6a1d3))
* **engine:** unify pins, repins and shared engine adapters ([e3f1e79](https://github.com/maxgfr/ultraindex/commit/e3f1e79566d188b8fe36cd23b601f38dde0d4d05))
* **engine:** unify pins, repins and shared engine adapters ([6211924](https://github.com/maxgfr/ultraindex/commit/6211924fdaf10ec46e037d6af87c6a258cf1ce91))

# [7.11.0](https://github.com/maxgfr/ultraindex/compare/v7.10.1...v7.11.0) (2026-09-08)


### Features

* **engine:** re-pin vendored engines ([ec04d63](https://github.com/maxgfr/ultraindex/commit/ec04d63b8f8e7d8e177df5cd42dd1b2dd98aee23))

## [7.10.1](https://github.com/maxgfr/ultraindex/compare/v7.10.0...v7.10.1) (2026-09-07)


### Bug Fixes

* remove obsolete generated verification batches safely ([fb0372a](https://github.com/maxgfr/ultraindex/commit/fb0372a4ec6301ec8145a86035e95c37f9f14568))

# [7.10.0](https://github.com/maxgfr/ultraindex/compare/v7.9.0...v7.10.0) (2026-09-07)


### Features

* harden verification, add workflows and require explicit skill invocation ([8a59889](https://github.com/maxgfr/ultraindex/commit/8a5988996022d14c9a1c3546502d443137d0da33))

# [7.9.0](https://github.com/maxgfr/ultraindex/compare/v7.8.0...v7.9.0) (2026-09-07)


### Features

* **engine:** re-pin vendored engines ([4c7357e](https://github.com/maxgfr/ultraindex/commit/4c7357ea399011887162b5151dabecd974732635))

# [7.8.0](https://github.com/maxgfr/ultraindex/compare/v7.7.0...v7.8.0) (2026-09-03)


### Features

* **engine:** re-pin vendored engines ([60aae01](https://github.com/maxgfr/ultraindex/commit/60aae018f749fe1c035e09df93a0d313c7620bf5))

# [7.7.0](https://github.com/maxgfr/ultraindex/compare/v7.6.0...v7.7.0) (2026-09-02)


### Features

* **engine:** re-pin vendored engines ([dc5cb58](https://github.com/maxgfr/ultraindex/commit/dc5cb58bc7778332bf4331687d383f74166b3a65))

# [7.6.0](https://github.com/maxgfr/ultraindex/compare/v7.5.0...v7.6.0) (2026-08-31)


### Features

* **engine:** re-pin vendored engines ([fa16de2](https://github.com/maxgfr/ultraindex/commit/fa16de2ba222719539788a7676942a15e1224c3a))

# [7.5.0](https://github.com/maxgfr/ultraindex/compare/v7.4.0...v7.5.0) (2026-08-25)


### Bug Fixes

* make ultraindex compatible with Codex ([d1f3129](https://github.com/maxgfr/ultraindex/commit/d1f3129be913372a30d0fb935eb3cc7e3d6e889e))


### Features

* **engine:** re-pin vendored engines ([cac631c](https://github.com/maxgfr/ultraindex/commit/cac631c109a438b9ba82a3788a6484338c48d047))

# [7.4.0](https://github.com/maxgfr/ultraindex/compare/v7.3.0...v7.4.0) (2026-08-05)


### Features

* **engine:** re-pin codeindex v2.27.1 ([04507df](https://github.com/maxgfr/ultraindex/commit/04507df2132fcc34bb45e7fb14f4bcd3be0f5c7a))

# [7.3.0](https://github.com/maxgfr/ultraindex/compare/v7.2.0...v7.3.0) (2026-08-05)


### Bug Fixes

* **store:** match the engine's artifact schema, and prove it stays matched ([627b732](https://github.com/maxgfr/ultraindex/commit/627b7326cfb410a14553f1543fd8c752e1e4a110))


### Features

* **cli:** expose the vendored engine directly, and pin codeindex v2.27.0 ([3826319](https://github.com/maxgfr/ultraindex/commit/382631924efad6eb1bb69784d48b71f730ba4ec4))
* **engine:** re-pin codeindex v2.22.0 ([f0e0951](https://github.com/maxgfr/ultraindex/commit/f0e09517ec6ea6ebcdf6f5e8e2a947ac0d23006c))
* **engine:** re-pin codeindex v2.24.2 ([106f647](https://github.com/maxgfr/ultraindex/commit/106f6474da4b1fc81b0da3f5c945cdcaf45e2868))
* **engine:** re-pin codeindex v2.26.0 ([9e4141c](https://github.com/maxgfr/ultraindex/commit/9e4141cf081d9829b8f9feb33ad23d76b15aea2c))

# [7.2.0](https://github.com/maxgfr/ultraindex/compare/v7.1.0...v7.2.0) (2026-07-29)


### Features

* **mcp:** serve ultraindex over the Model Context Protocol ([d7b1263](https://github.com/maxgfr/ultraindex/commit/d7b12638b4f928d226e79b9e8720c0baed565e56))

# [7.1.0](https://github.com/maxgfr/ultraindex/compare/v7.0.0...v7.1.0) (2026-07-26)


### Features

* **engine:** re-pin codeindex v2.20.1 ([d83a72f](https://github.com/maxgfr/ultraindex/commit/d83a72f78808d8263d22a128dd2974e90f254ba9))

# [7.0.0](https://github.com/maxgfr/ultraindex/compare/v6.1.1...v7.0.0) (2026-07-25)


* fix(prose)!: record an unearned stamp on the pointer, not in a build note ([ea36792](https://github.com/maxgfr/ultraindex/commit/ea36792042d1c4df0a192c171514bc37a4fa3031))


### Bug Fixes

* **delta:** an indexed file that grew past --max-bytes is stale, not skippable ([4370f68](https://github.com/maxgfr/ultraindex/commit/4370f68980fc5286ee934421173b65627e71f158))


### BREAKING CHANGES

* an entry whose recorded source state was stamped without
evidence now reports as unverifiable rather than fresh. Indexes that lost their
manifest.json will surface entries they previously showed as current — revise
the prose to clear it.

## [6.1.1](https://github.com/maxgfr/ultraindex/compare/v6.1.0...v6.1.1) (2026-07-25)


### Bug Fixes

* **semantic,delta:** four silent-wrong-answer bugs found by adversarial probing ([1647839](https://github.com/maxgfr/ultraindex/commit/164783905339ebfcad8311407e17f21d39b420b1))

# [6.1.0](https://github.com/maxgfr/ultraindex/compare/v6.0.1...v6.1.0) (2026-07-25)


### Bug Fixes

* **engine:** drop the duplicate hubThreshold, correct the barrel's own rules ([3be4d6b](https://github.com/maxgfr/ultraindex/commit/3be4d6bf59a604943eca7617ead2d933d083e761))
* **orchestrate:** the fan-out is partly revision work — say so in the contract ([2078736](https://github.com/maxgfr/ultraindex/commit/2078736eae6e425f90f66db2129bd9e842ac1214))
* **prose:** close two ways a stale entry could quietly report fresh ([4356db7](https://github.com/maxgfr/ultraindex/commit/4356db7bff346cd33f95827d9e93d4a66eeef50e))


### Features

* **engine:** re-pin codeindex v2.19.0 → v2.19.1 ([eb4d913](https://github.com/maxgfr/ultraindex/commit/eb4d913a323a3608af9893f0715887bc8f387e57))

## [6.0.1](https://github.com/maxgfr/ultraindex/compare/v6.0.0...v6.0.1) (2026-07-25)


### Bug Fixes

* **delta:** stop refusing forever on a file the indexer never indexes ([961388f](https://github.com/maxgfr/ultraindex/commit/961388f8f1bce9a4b2c201f7937a0f487dee6f70))

# [6.0.0](https://github.com/maxgfr/ultraindex/compare/v5.8.0...v6.0.0) (2026-07-25)


* feat(semantic)!: keyless embeddings, drop the Docker/provider prerequisite ([d05ba74](https://github.com/maxgfr/ultraindex/commit/d05ba740017ab7b8d5d92083dee3562a73387648))
* refactor(mcp)!: drop the codeindex passthrough ([eb90af2](https://github.com/maxgfr/ultraindex/commit/eb90af2827ef8d0bb867c571e7d2552194416897))


### Bug Fixes

* **repo:** remove the orphaned e2e workflow, record engine provenance ([a294acf](https://github.com/maxgfr/ultraindex/commit/a294acfcffcb2521b99cf5f4defb12a7b0006e01))


### Features

* **prose:** per-entry freshness — know when an explanation outlived its code ([ac6ea2e](https://github.com/maxgfr/ultraindex/commit/ac6ea2e10ebcdc081490f9a5534e8c067b29771a))
* reposition ultraindex as the verified knowledge layer over codeindex ([83cca08](https://github.com/maxgfr/ultraindex/commit/83cca08686cfa5ddde241a913bb481e255ec46c1))


### BREAKING CHANGES

* `ultraindex mcp` is removed. Register the engine's server
instead: `claude mcp add codeindex -- codeindex mcp`.
* the ULTRAINDEX_EMBED_BASE_URL / ULTRAINDEX_EMBED_MODEL /
ULTRAINDEX_EMBED_API_KEY env vars and <out>/semantic.json are gone; set
CODEINDEX_EMBED_ENDPOINT to prefer a local embedding server. Existing
vectors.json files are re-embedded on the next `embed` (the modelId changes).

# [5.8.0](https://github.com/maxgfr/ultraindex/compare/v5.7.0...v5.8.0) (2026-07-24)


### Features

* **engine:** re-pin codeindex v2.16.0 ([1bfafc1](https://github.com/maxgfr/ultraindex/commit/1bfafc14a76c6f64eb6c8febe819f06636d8cb2c))

# [5.7.0](https://github.com/maxgfr/ultraindex/compare/v5.6.0...v5.7.0) (2026-07-24)


### Features

* **engine:** re-pin codeindex v2.15.0 ([9270cdd](https://github.com/maxgfr/ultraindex/commit/9270cdd113b79b3c63e04c4514d78004cd32bb06))

# [5.6.0](https://github.com/maxgfr/ultraindex/compare/v5.5.0...v5.6.0) (2026-07-24)


### Features

* **engine:** re-pin codeindex v2.14.0 ([50da78d](https://github.com/maxgfr/ultraindex/commit/50da78d2ab544d73225cc4fb6c41ba7a299c2dbd))

# [5.5.0](https://github.com/maxgfr/ultraindex/compare/v5.4.0...v5.5.0) (2026-07-24)


### Features

* **cli:** expose the vendored engine MCP server as ultraindex mcp ([1d55961](https://github.com/maxgfr/ultraindex/commit/1d55961cb961f0cd3678d37643c18ae33f36c00c))

# [5.4.0](https://github.com/maxgfr/ultraindex/compare/v5.3.0...v5.4.0) (2026-07-24)


### Features

* **engine:** re-pin codeindex v2.13.0 ([814dfb1](https://github.com/maxgfr/ultraindex/commit/814dfb11ee9d146612a01d9fba1f8f4058c01650))

# [5.3.0](https://github.com/maxgfr/ultraindex/compare/v5.2.1...v5.3.0) (2026-07-24)


### Features

* **engine:** re-pin codeindex v2.13.0 ([0a74925](https://github.com/maxgfr/ultraindex/commit/0a74925d595ca64adf5f04884c34e4b63ca569c2))

## [5.2.1](https://github.com/maxgfr/ultraindex/compare/v5.2.0...v5.2.1) (2026-07-23)


### Bug Fixes

* **engine:** ship the codeindex v2.12.0 re-pin in a release ([fcb8dc0](https://github.com/maxgfr/ultraindex/commit/fcb8dc08bd7cc6d8c6840931c56ba038cc42c629)), closes [#9](https://github.com/maxgfr/ultraindex/issues/9)

# [5.2.0](https://github.com/maxgfr/ultraindex/compare/v5.1.0...v5.2.0) (2026-07-23)


### Features

* **engine:** re-pin the codeindex engine at v2.10.0 ([23acc3d](https://github.com/maxgfr/ultraindex/commit/23acc3db21aa0c234eb7b28196d4827180648da2))

# [5.1.0](https://github.com/maxgfr/ultraindex/compare/v5.0.0...v5.1.0) (2026-07-21)


### Features

* **ast:** extract CommonJS assignment-style JS/TS definitions ([7a8df94](https://github.com/maxgfr/ultraindex/commit/7a8df944d6a232b38f77a8234dffc94ce27056be))
* **community:** put Louvain clusters to work in find and surface surprises ([8d3b5c3](https://github.com/maxgfr/ultraindex/commit/8d3b5c36959e17d94ad4646d6cbc5accb5d0e26b))
* **delta:** diff-driven, risk-scored review command ([59346f0](https://github.com/maxgfr/ultraindex/commit/59346f099a54fd7c41b517a590f6e36e8d2163f8))
* **graph:** add PageRank + betweenness centrality to graph.json (schema v4) ([7552046](https://github.com/maxgfr/ultraindex/commit/7552046cf4038259597ab8481eb93b2bf0e2be9a))
* **render:** rank Hubs by pagerank and surface Bridges in INDEX.md ([4d3f59d](https://github.com/maxgfr/ultraindex/commit/4d3f59de328fb6cebb51d889d92d360d9dc6aa1a)), closes [hi#betweenness](https://github.com/hi/issues/betweenness)
* **tests-map:** derive tests→code coverage from the graph ([e7a9e84](https://github.com/maxgfr/ultraindex/commit/e7a9e84b80d406cb2bee7ec0556fd910a31eaab9))

# [5.0.0](https://github.com/maxgfr/ultraindex/compare/v4.1.1...v5.0.0) (2026-07-10)


* feat(graph)!: resolve cross-file call edges with import-evidence confidence ([f1b23db](https://github.com/maxgfr/ultraindex/commit/f1b23db1ad8f016b0175efe0d87ecfe369f0de99))


### Bug Fixes

* address whole-branch review (schema comment, call-edge tests, via/budget polish) ([ed0de38](https://github.com/maxgfr/ultraindex/commit/ed0de38d7c38a182cd03bd27ed8ff3d9d2e38450))
* **check:** fail closed on unadjudicated claims in the --semantic coverage gate ([0e3a2b7](https://github.com/maxgfr/ultraindex/commit/0e3a2b700ed820e0d5d4576ebe3bdbd6f9d4c1ac)), closes [hi#assurance](https://github.com/hi/issues/assurance)
* **extract:** stop deriving the summary "!" from a `/*!` preserve banner ([93a68ce](https://github.com/maxgfr/ultraindex/commit/93a68ce07675e2bb8b6079d1bbacb21f03c9b489))
* **render:** don't claim "No exported symbols detected" when the module has symbols ([3066b57](https://github.com/maxgfr/ultraindex/commit/3066b574d266f6cc04d31149bd533e1ec1be7ea2))
* **verify:** backfill the worklist pair for digest-less skeptic verdicts ([8870420](https://github.com/maxgfr/ultraindex/commit/887042064ae2d781a92a6fd62639a652566ceb82))


### Features

* budget-capped evidence, neighbors --kind + hub-gating, stat fastpath ([b1b6609](https://github.com/maxgfr/ultraindex/commit/b1b66096820332a207d87bb72b6e7ea8647238ed))
* **find:** fold diacritics, square coverage, add full-query tier + tiered symbol ranking ([f12ea6f](https://github.com/maxgfr/ultraindex/commit/f12ea6f11645b4a92ed4b9004d59e12ab56f57ac))
* **find:** index exported symbol names and expand seed hits over the module graph ([8045d01](https://github.com/maxgfr/ultraindex/commit/8045d01411ead39c7cf167244b2fadb020d07017))
* **graph:** cluster modules into communities for navigation ([bd660bb](https://github.com/maxgfr/ultraindex/commit/bd660bb13ee815791f8f35ceeea8262cff7790fa))
* **impact,neighbors:** traverse call edges and surface their confidence ([de738e1](https://github.com/maxgfr/ultraindex/commit/de738e145def899c03b09e923811c0bbf3a3115b))


### BREAKING CHANGES

* the on-disk artifact grows a `call` edge kind and an optional
`Edge.confidence`, and the extraction record grows `FileRecord.calls` /
`importedNames` — SCHEMA_VERSION and EXTRACTOR_VERSION both bump 2 → 3, so an
index or cache written by an older engine is rejected and rebuilt.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>

## [4.1.1](https://github.com/maxgfr/ultraindex/compare/v4.1.0...v4.1.1) (2026-07-09)


### Bug Fixes

* **orchestrate:** reject foreign answer worklists; derive CLI join line per phase ([#3](https://github.com/maxgfr/ultraindex/issues/3)) ([24a3a5f](https://github.com/maxgfr/ultraindex/commit/24a3a5f49f7605618bb19b43dbc0affb57d23c70))

# [4.1.0](https://github.com/maxgfr/ultraindex/compare/v4.0.0...v4.1.0) (2026-07-09)


### Features

* **orchestrate:** emit the enrich fan-out workflow + contracts + runbook ([#2](https://github.com/maxgfr/ultraindex/issues/2)) ([2e3a2db](https://github.com/maxgfr/ultraindex/commit/2e3a2db5b22a34d6866ca264d5b17f23bcc8500d))

# [4.0.0](https://github.com/maxgfr/ultraindex/compare/v3.0.0...v4.0.0) (2026-07-08)


* feat(verify)!: re-reduce verdicts and re-validate cited excerpts at check time ([b609f6e](https://github.com/maxgfr/ultraindex/commit/b609f6e406091782309b698a310b269d6c13fdfc))


### BREAKING CHANGES

* check --answer --semantic now exits non-zero when the cited
source changed after adjudication or when VERIFY.json lacks verdicts[];
re-run `verify` and re-adjudicate after any source change.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>

# [3.0.0](https://github.com/maxgfr/ultraindex/compare/v2.2.0...v3.0.0) (2026-07-07)


* feat(engine)!: extract symbols via tree-sitter (AST-first, regex fallback) ([9310047](https://github.com/maxgfr/ultraindex/commit/9310047406d56b345f95ac7bc4b948975a704a01))
* feat(verify)!: harden the grounding gates against silent bypasses ([e5ad37c](https://github.com/maxgfr/ultraindex/commit/e5ad37cee678496dd8493bf8aca000ebb43e8bf0)), closes [hi#assurance](https://github.com/hi/issues/assurance)


### Features

* **ast:** tree-sitter extraction engine (loader + programmatic extractor) ([d5b7ec9](https://github.com/maxgfr/ultraindex/commit/d5b7ec91082f99623b812d7eb3a25bf5443b3e7d))
* **build:** incremental extraction cache (cache.json) ([6141311](https://github.com/maxgfr/ultraindex/commit/6141311a996606acbf87ef081f0ab16d38af8213))
* **cli:** `symbols` and `impact` navigation commands ([8633ce4](https://github.com/maxgfr/ultraindex/commit/8633ce4f79cd96699d34539e138a1d9e0c15cc9e))
* **engine:** schema v2 socle — surfaced caps, O(module) entry rendering ([09bf3c3](https://github.com/maxgfr/ultraindex/commit/09bf3c3fdeb6721473db84dc2e5a12e60ddba642))
* **find:** IDF term weighting, cosine floor, hybrid ask ([86aecca](https://github.com/maxgfr/ultraindex/commit/86aecca7155179199843cfd6da61384aa51482b7))
* **graph:** code→code `use` edges + symbols.json refs ([fd6ee56](https://github.com/maxgfr/ultraindex/commit/fd6ee5653bcf07a5fe251b674836c4246badf736))
* **index:** emit symbols.json — persisted symbol definition table ([0f59cca](https://github.com/maxgfr/ultraindex/commit/0f59cca7fe4f4d7d379de4d88b417be917df31d7))
* **resolve:** import edges for C/C++, Ruby, PHP, C# ([9a1251e](https://github.com/maxgfr/ultraindex/commit/9a1251eb3fd17860f414546dada7173352c54609)), closes [#include](https://github.com/maxgfr/ultraindex/issues/include)


### BREAKING CHANGES

* check --answer --semantic without a VERIFY.json now exits
non-zero instead of skipping the semantic gate.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>
* the index is schema v2 and symbol extraction changed; existing
indexes must be rebuilt.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>

# [2.2.0](https://github.com/maxgfr/ultraindex/compare/v2.1.0...v2.2.0) (2026-06-16)


### Bug Fixes

* harden grounding and verify gates against bypass and false coverage ([d901a1f](https://github.com/maxgfr/ultraindex/commit/d901a1f9edee8f12e829b521bb1277cbe10ddc29))


### Features

* **skill:** document the semantic verify gate and subagent orchestration ([082b4ff](https://github.com/maxgfr/ultraindex/commit/082b4ffd9fd3c0b47f3b476895a6382ccf9d617d)), closes [hi#assurance](https://github.com/hi/issues/assurance) [hi#assurance](https://github.com/hi/issues/assurance) [#4](https://github.com/maxgfr/ultraindex/issues/4)

# [2.1.0](https://github.com/maxgfr/ultraindex/compare/v2.0.0...v2.1.0) (2026-06-15)


### Features

* semantic verify gate — verify + check --semantic ([#1](https://github.com/maxgfr/ultraindex/issues/1)) ([53eba85](https://github.com/maxgfr/ultraindex/commit/53eba8534f7057a3521e7b0006948c0b5ed2b7dd))

# [2.0.0](https://github.com/maxgfr/ultraindex/compare/v1.3.0...v2.0.0) (2026-06-11)


* feat!: merge navigator into a single auto-routing ultraindex skill ([3ca32e8](https://github.com/maxgfr/ultraindex/commit/3ca32e803f316771d54fe1ae4d05df83ced4671e))


### Features

* **find:** identifier splitting, light stemming, synonyms in lexical ranking ([a21dc42](https://github.com/maxgfr/ultraindex/commit/a21dc42cfb66ab628290dfa6630204ed69a3bb2e))
* **semantic:** docker-compose for a local, key-free embeddings provider ([1365705](https://github.com/maxgfr/ultraindex/commit/1365705e400e2e397762a2e23185948ddf4a8ca7))
* **semantic:** optional embeddings provider, embed command, hybrid find via RRF ([4aefbea](https://github.com/maxgfr/ultraindex/commit/4aefbeaab8219cae68b0f4a7e1975778aea9d696))


### BREAKING CHANGES

* the ultraindex-nav skill is removed — its navigator
workflow now lives inside the ultraindex skill. Reinstall with
`npx skills add maxgfr/ultraindex`.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>

# [1.3.0](https://github.com/maxgfr/ultraindex/compare/v1.2.0...v1.3.0) (2026-06-10)


### Bug Fixes

* **resolve:** support exports maps, root tsconfig.base.json, multi-module go with replace ([ba63b2c](https://github.com/maxgfr/ultraindex/commit/ba63b2c1f54f458e36f5d54d577b7903f581235b))


### Features

* **cli:** agent-facing surface — status command, find over enriched prose, map --json, reasonHints ([caefb8e](https://github.com/maxgfr/ultraindex/commit/caefb8e9a55c1161855f29cb18d730918683c052))
* **e2e:** empirical validation harness against real public monorepos ([fda1fe2](https://github.com/maxgfr/ultraindex/commit/fda1fe2c678bc9818b8eae0fae37781f0035ebd8))
* **resolve:** import edges for Rust (mod/use, cross-crate) and Java (package mapping) ([ce65a79](https://github.com/maxgfr/ultraindex/commit/ce65a79e4e4307124184ff703490ad78fe867c82))

# [1.2.0](https://github.com/maxgfr/ultraindex/compare/v1.1.0...v1.2.0) (2026-06-09)


### Bug Fixes

* harden monorepo resolution, import extraction, grounding & encoding ([d133a16](https://github.com/maxgfr/ultraindex/commit/d133a16ac300c6e891c98bc507ed743f11a8b64e))
* harden the index against real monorepos (tsconfig parsing, aliases, BOM) ([ef79cee](https://github.com/maxgfr/ultraindex/commit/ef79cee830fb7545872ad57891850b32a1a81ad6))


### Features

* **cli:** report resolution diagnostics in `build --json` ([ee2d6be](https://github.com/maxgfr/ultraindex/commit/ee2d6be04e2ff352ab2cd475b455c1df24858b29))

# [1.1.0](https://github.com/maxgfr/ultraindex/compare/v1.0.0...v1.1.0) (2026-06-09)


### Bug Fixes

* harden the grounding gate (adversarial audit findings) ([1f75752](https://github.com/maxgfr/ultraindex/commit/1f7575226c24f94e409d50858f30d698e2808d08))


### Features

* grounded, citation-checked AI analysis (ultradoc-style) ([ff815d3](https://github.com/maxgfr/ultraindex/commit/ff815d3102805567979d4596e4d3135fe598403b))

# 1.0.0 (2026-06-09)


### Bug Fixes

* monorepo + extraction/ranking fixes from adversarial audit ([bdbfca2](https://github.com/maxgfr/ultraindex/commit/bdbfca250fb467321132e8d0d17c066e698fef02))
* pass --repo to check in demo + CI; align docs ([eb8c290](https://github.com/maxgfr/ultraindex/commit/eb8c290a67fb5ce216020ddaba4c224defa68eaa))
* sharpen extraction, resolution and ranking on large real repos ([320d404](https://github.com/maxgfr/ultraindex/commit/320d404276b43b5065819dcd25f1c7a220f587eb))


### Features

* initial ultraindex — repo encyclopedia generator + light navigator ([a31518a](https://github.com/maxgfr/ultraindex/commit/a31518a921bcdd29d32af15a7aa1cc7e021f54d0))
