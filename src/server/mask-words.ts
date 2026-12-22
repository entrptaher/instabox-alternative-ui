// The word lists of the name mask (src/server/mask.ts). They are general:
// words of names and what may stand in their place, invented people, companies
// and texts, and the public words of files, commands and hosts.
// Nothing here comes from an account.

const list = (s: string) => s.trim().split(/\s+/)

/**
 * Common words of infrastructure and public names. They stay in what a user did
 * not name: a system path, a command, the answer of a third party, the parts of
 * a public URL. In a name that a user gave they decide nothing: see `GLUE` and
 * `CLASSES`. Lowercase.
 */
export const KEEP = new Set(
  list(`
  machine machines vm vms instance instances group groups cpu memory disk disks storage
  vault vaults support staff system
  actions issue issues pull pulls tree blob commits compare workflows checks wiki services
  zst tgz bz2 xz rar iso img qcow2 ndjson jsonl env ini conf cfg
  a an and the of for with to in on at by my our new old next last first api apis app
  apps web www site core build builds builder test tests testing e2e preview previews
  agent agents main master dev devs develop development prod production staging stage
  qa uat sandbox sandboxes box boxes demo demos docs doc ci cd cicd runner runners job
  jobs worker workers server servers service services svc backend frontend front back
  ui ux db database databases data cache redis postgres postgresql mysql mongo mongodb
  sqlite kafka queue queues cron scheduler proxy gateway auth admin dashboard console
  cli sdk bot bots lab labs playground scratch temp tmp nightly daily weekly release
  releases hotfix fix fixes feature features feat chore bugfix branch pr prs mr review
  reviews eval evals bench benchmark benchmarks perf load smoke lint linux mac macos
  windows android ios ubuntu debian alpine fedora arch nix nixos docker container
  containers k8s kube kubernetes helm terraform node nodejs deno bun python py go
  golang rust java ruby rails php elixir swift kotlin js ts typescript javascript react
  nextjs vue svelte angular vite webpack esbuild jupyter notebook notebooks ml ai llm
  llms gpu gpus cpu model models training train inference chrome chromium firefox
  browser browsers desktop vnc terminal shell bash zsh fish ssh git home user users
  root guest default x86 x64 arm arm64 amd64 aarch64 port ports http https tcp udp url
  urls uri host hosts local localhost remote origin upstream public private internal
  external shared team teams org orgs workspace workspaces personal project projects
  repo repos src lib libs bin etc var opt usr config configs settings env envs secret
  secrets key keys token tokens password passwords pass id ids name names label labels
  tag tags run runs start stop pause resume snapshot snapshots image images template
  templates base universal standard small medium large xlarge mini micro nano pro free
  enterprise storybook vitest jest playwright cypress selenium puppeteer codex claude
  openai anthropic gemini copilot cursor mcp rag search index graphql rest grpc rpc
  websocket ws socket sockets stream streams event events webhook webhooks hook hooks
  log logs metrics monitor monitoring alert alerts trace traces tracing analytics
  report reports export exports import imports sync backup backups restore migrate
  migration migrations seed seeds fixture fixtures mock mocks stub stubs sample samples
  example examples starter boilerplate setup init install deploy deploys deployment
  deployments infra infrastructure ops devops platform cluster clusters nodes edge cdn
  dns mail email emails smtp sms push notify notification notifications payment
  payments billing checkout cart shop store orders order invoice invoices account
  accounts profile profiles login logins signup session sessions bridge fork forks row
  gen purpose owner owners member members invite invites readme package packages json
  yaml yml toml md txt lock tsx jsx mjs cjs html css scss png jpg jpeg gif svg pdf csv
  zip tar gz sh dockerfile makefile license changelog gitignore dist out target
  coverage assets static components pages routes utils styles scripts tools vendor cmd
  pkg v1 v2 v3 alpha beta gamma delta rc canary stable latest lts insta instabox volume
  volumes drive files file folder folders tmpfs mnt media cloud clouds aws gcp azure
  google github gitlab bitbucket cloudflare vercel netlify stripe slack discord notion
  linear figma sentry datadog supabase firebase heroku railway fly render huggingface
  ollama nvidia cuda pytorch torch tensorflow npm pnpm yarn pip conda brew homebrew apt
  apk ghcr gcr ecr s3 r2 ec2 lambda client clients access refresh hostname username dsn
  endpoint endpoints region zone us eu ap west east north south central primary
  secondary replica replicas read write readonly full lite light dark night day hour
  hours minute minutes week month year one two three four five six seven eight nine ten
  second third big tiny huge fast slow quick hot cold warm high low up down left right
  top bottom off yes no true false null none all any each every other more less only
  just is are was be been not copy draft wip todo done notes note blog www2 status
  health healthcheck check checks ping version versions upgrade update updates tool
  util pool pools metal manager computer computers use uses operator operators
  assistant assistants chat chats research experiment experiments exp trial poc
  prototype mvp beta2 monorepo website landing marketing devbox devbox2
  `),
)

/**
 * Words that hold a name together ("pr" in `web-pr-12`): one stays while
 * another part of the name changes. A name of such words alone changes too.
 */
export const GLUE = new Set(
  list(`
  a an and the of or for with without to in into on at by as via per from my our your new old next
  last first before after no not non
  pr prs mr mrs feat feature features fix fixes hotfix bugfix chore refactor revert wip tmp temp
  linux macos mac osx ios ipados android windows win ubuntu debian alpine x86 x64 arm arm64 amd64
  aarch64 cpu gpu gpus cli sdk
  `),
)

/**
 * Words of names, by what they say. A word of a name becomes another word of
 * its class, so that `billing-api-main` stays the name of a machine and is no
 * longer the user's. The first class that has a word is its class.
 */
export const CLASSES: ReadonlyArray<ReadonlyArray<string>> = [
  // What a product does.
  list(`
  billing checkout storefront cart payment invoice order catalog pricing tax shipping inventory
  booking customer account profile chat inbox calendar loyalty coupon refund ledger subscription
  warehouse marketplace onboarding permission forecast survey campaign newsletter fleet dispatch
  claims intake roster payroll procurement tracking portal wallet voucher quote returns wishlist
  auction rental appointment timesheet shop store commerce recommendation referral
  `),
  // What a part of a system is.
  list(`
  api web www app frontend backend server service svc worker gateway proxy scheduler queue cron
  daemon relay router edge hub broker cache db database console admin dashboard auth graphql rest
  rpc websocket listener consumer producer collector resolver dispatcher
  `),
  // What a machine or a tool is.
  list(`
  runner builder agent bot helper assistant operator box lab sandbox playground workspace bench
  desk studio harness toolkit crew pilot monitor watcher machine vm instance host workbench station
  `),
  // What a job does.
  list(`
  build compile bundle deploy publish test check lint verify scan train tune sync import export
  backfill reindex migrate index crawl ingest transform package validate typecheck assemble
  provision rollout release ship
  `),
  list('ci cicd checks pipeline pipelines verification'),
  // Kinds of tests.
  list(`
  smoke sanity load soak stress perf performance e2e integration unit regression acceptance
  benchmark eval conformance latency chaos fuzz
  `),
  // Branches and environments.
  list(`
  main trunk master develop dev staging stage preview prod production canary nightly qa uat demo
  stable rc beta alpha weekly daily latest edge mainline default preprod pilot
  `),
  // Teams and fields.
  list(`
  ml ai data bi nlp vision analytics research platform infra ops core growth design mobile security
  devops sre finance legal sales marketing product science robotics
  `),
  // Sites and documents.
  list(`
  docs doc guide handbook manual wiki blog site website landing notes help faq tutorial changelog
  readme reference glossary cookbook magazine
  `),
  // Devices.
  list('laptop desktop workstation macbook tablet phone thinkpad pc notebook netbook'),
  // Formats.
  list('pdf csv json xml xlsx yaml html parquet markdown toml svg png'),
  // Tools that run on a port or in a job.
  list(`
  storybook jupyter grafana metabase superset adminer airflow minio prometheus kibana streamlit
  gradio temporal playwright cypress selenium puppeteer vitest jest ladle histoire
  `),
  list('codex claude aider cline cursor copilot gemini devin goose opencode windsurf'),
  list('chromium chrome firefox webkit safari brave opera vivaldi'),
  list('next nextjs react vue svelte angular astro nuxt remix solid django rails laravel flask fastapi phoenix'),
  list('node python ruby rust java php golang go elixir kotlin swift scala deno bun zig'),
  list('postgres postgresql mysql sqlite redis mongo mongodb kafka rabbitmq elastic clickhouse duckdb valkey'),
  list('cuda rocm torch pytorch tensorflow jax onnx triton keras vllm'),
  list('vs msvc msbuild dotnet buildtools winsdk nuget mingw'),
  // Work.
  list(`
  review audit triage planning discovery prototype study debug debugger profiler inspector tracer
  experiment trial spike poc draft scratch exploration
  `),
  // Saved states and copies.
  list(`
  seed fixture sample snapshot image backup archive dump base template starter copy upgrade update
  patch rollback migration cleanup restore clone mirror checkpoint baseline fork duplicate replica
  `),
  list('env config setup stack toolchain runtime environment settings kit'),
  list('deps dependencies types tooling lockfile configs vendor packages'),
  list('script task tool util macro snippet utility wrapper'),
  list('personal private shared internal external public team common'),
  list('cluster pod volume disk network vpn dns cdn registry tunnel bastion subnet'),
  // The words of `GLUE`, for a name that has no other.
  list('linux ubuntu debian alpine fedora arch centos rocky'),
  list('macos mac osx ios ipados android windows win'),
  list('feat feature fix hotfix bugfix chore refactor revert wip'),
]

/** Words of the classes that read badly in the place of another one ("Agent console" as "Vm www"): never the invented word. */
export const POOR = new Set(
  list('vm www machine instance svc server db desk host box pc doc rc uat edge cicd bi win mac osx android ios vs windows'),
)

/**
 * Common words of messages. One of them alone, as the name of a thing, is
 * replaced in a message only where the message names the thing (in quotes, or
 * after "machine").
 */
export const PLAIN = new Set(
  list(`
  able about above access account across action active add added after again against ago all allow
  allowed almost already also alone always amount another answer any anything apply around ask asked
  available average away back bad be because become been before begin behind below best better between
  both bring busy but call called came can cannot card care case cause change changed changes charge
  check choose clean clear click close closed code come common complete completed connect connected
  connection contact content continue control cost could create created current cut date day days dead
  delete deleted denied deny detail did different direct disabled do does done down drop due during
  each early easy edit eight either else empty enable enabled end ended ends enough enter entry error
  errors even event ever every example exceeded except exist exists exit expected expired expires extra
  fail failed failing fails failure fall false far fast few field file fill final find finish finished
  first five follow following found four free frank fresh full function further future general get give
  given gone good grace grant great ground group grow half hand handle hang hard has have he head health
  healthy heavy held here high hold home hope host hour hours how however idle if ignore ignored inside
  instead invalid is issue it item its join joined just keep kept key kill killed kind know large last
  late later least leave left length less let level light like limit limits line link list listen
  listening live load loaded local lock locked long look loop lost low made make many mark match max
  maximum may mean member memory message method might min minimum minute minutes miss missing mode month
  more most mount move moved much must name named near need needed needs never next nice night none
  normal not nothing now number off offer often ok old once one only open opened operation option order
  other others out outside over own owner page paid part pass passed past path pause paused pay pending
  people per place plan please point policy port possible present press previous problem process
  processes program provide pull push put question quick quiet quota rate reach reached read ready real
  reason receive received recent record refused region reject rejected remain remote remove removed
  repeat replace reply report request requests require required rerun reset resize resource response
  rest restart restarted restore result resume resumed retry return right role root rose round rule run
  running runs safe same save saved say second seconds section see seen select send sent serve session
  set setting several she ship short should show shown shut side sign signal signed simple since single
  size sky skip sleep slow small so some soon source space speed spend stand start started starting
  starts state status stay step still stop stopped stopping stops storage store stream strong stuck
  such support sure suspended switch system table take taken target task tell ten than that them then
  there these they thing think this those three through time times timeout title today together too took
  top total touch track traffic transfer true try turn two type unable under unknown unlinked until
  unused up update upload usage use used user using usual valid value version very view visit volume
  wait waited waiting waits wake want warm warning was watch way week well went were what when where
  whether which while who whole why will window wish within word work worked workflow working works
  world would write written wrong year yes yet zero
  `),
)

/** What the app and the API use in an address: no invented name is one of these. */
export const RESERVED = new Set(
  list(`
  v1 me orgs org machines machine snapshots snapshot ports port usage templates template support
  tickets ticket sessions session operations operation members member invites invite keys key secrets
  secret github stats installations jobs job webhooks webhook deliveries delivery events event
  identities identity exports export oauth apps grants billing topup portal disk logs metrics
  processes files file content vault desktop stream messages message close feedback volumes volume
  discord start stop suspend resume fork retry test rotate resend regenerate invalidate app
  profile preferences settings ci new login logout state name cost updated problem problems none all
  running paused stopped error failed waiting starting completed asc desc yours linux macos windows gpu
  overview terminal general size internet access services yes no true false null undefined instabox
  success failure cancelled queued user idle
  `),
)

/** Users that an operating system or an image brings: not a person. */
export const SYSTEM_USERS = new Set(
  list(`
  root dev ubuntu debian admin administrator user guest runner node postgres redis mysql nginx nobody
  daemon www-data systemd systemd-network systemd-resolve systemd-timesync messagebus syslog sshd git
  docker codespace vscode ec2-user
  `),
)

/** Accounts of public services that act on their own. */
export const PUBLIC_BOTS = new Set(
  list('dependabot[bot] renovate[bot] github-actions[bot] github-merge-queue[bot] dependabot renovate github-actions web-flow'),
)

/** Words of files, folders and programs that an operating system or a public package brings, with `KEEP`. */
export const SYSTEM_WORDS = new Set(
  list(`
  proc sys srv boot sbin lost found systemd journald logind udevd resolved timesyncd networkd dockerd
  containerd shim runc sshd init daemon modules bashrc profile zshrc gitconfig npmrc netrc ssh aws
  viminfo history share lib32 lib64 libexec locale include games spool snap run lock locks tmux htop
  vim nano less grep tail head cat ps top curl wget rsync nginx apache caddy haproxy uvicorn gunicorn
  celery puma sidekiq turbo tsc npx bunx nuxt astro remix server manage background writer checkpointer
  walwriter autovacuum launcher logical replication watch dir fd unix sock pid conf main index app data
  authorized known hosts modprobe crond cron agetty getty tty dbus polkit rsyslogd chronyd ntpd snapd
  exe dll so node_modules site dist venv virtualenv pycache wsgi asgi manage cargo rustup nvm pyenv
  local state autostart applications fonts icons themes xfce xfce4 xorg xvfb pulseaudio pipewire
  novnc websockify gnome kde session instabox-guest-agent readme licence contributing
  `),
)

/** The words of environment variables that name a public service or say what the value is. */
export const ENV_PUBLIC = new Set(
  list(`
  OPENAI ANTHROPIC CLAUDE GEMINI GOOGLE GITHUB GH GITLAB BITBUCKET NPM PYPI SENTRY STRIPE SLACK DISCORD
  TELEGRAM TWILIO SENDGRID RESEND POSTMARK MAILGUN AWS GCP GCLOUD AZURE CLOUDFLARE CF R2 S3 VERCEL
  NETLIFY SUPABASE FIREBASE HEROKU FLY RAILWAY RENDER NEON PLANETSCALE UPSTASH TURSO MONGO MONGODB
  POSTGRES POSTGRESQL PG MYSQL REDIS KAFKA ELASTIC ELASTICSEARCH ALGOLIA DATADOG DD NEWRELIC HONEYCOMB
  LINEAR NOTION JIRA ATLASSIAN FIGMA HF HUGGINGFACE HUGGING FACE HUB REPLICATE TOGETHER GROQ MISTRAL
  COHERE DEEPSEEK OPENROUTER PERPLEXITY TAVILY EXA SERPER PINECONE WEAVIATE QDRANT LANGCHAIN LANGSMITH
  LANGFUSE WANDB CLERK AUTH0 OKTA WORKOS DOCKER DOCKERHUB GHCR CARGO TURBO CODECOV SONAR CHROMATIC EXPO
  POSTHOG SEGMENT MIXPANEL INSTABOX NEXT NEXTAUTH VITE NODE DJANGO FLASK RAILS LARAVEL
  API KEY KEYS TOKEN TOKENS SECRET SECRETS URL URI DSN ID ACCESS REFRESH AUTH PASSWORD PASS PASSWD USER
  USERNAME HOST PORT REGION DATABASE DB DIRECT CONNECTION STRING PRIVATE PUBLIC PUBLISHABLE WEBHOOK
  SIGNING ENCRYPTION JWT SESSION COOKIE SERVICE ACCOUNT ROLE ANON APP CLIENT ENDPOINT BASE ENV DEFAULT
  READ WRITE ONLY DEPLOY BOT SMTP MAIL EMAIL PERSONAL
  `),
)

/** Public hosts whose first label a user chose (`acme.vercel.app`). */
export const TENANT_DOMAINS = new Set(
  list(`
  github.io workers.dev pages.dev vercel.app netlify.app herokuapp.com railway.app fly.dev render.com
  onrender.com supabase.co firebaseio.com web.app slack.com sentry.io notion.so ngrok.app ngrok.io
  azurewebsites.net windows.net cloudfront.net atlassian.net zendesk.com okta.com auth0.com
  `),
)

/** Labels of a host that say what it serves: they stay before a domain that changes. */
export const HOST_LABELS = new Set(
  list(`
  www api app apps cdn static assets img media mail smtp imap ftp docs status hooks webhooks auth login
  sso id accounts registry download downloads files s3 raw objects ws socket staging dev test prod
  admin dashboard console internal git
  `),
)

/** Domains of public mail providers: an address there keeps its domain. */
export const MAIL_PROVIDERS = new Set(
  list(`
  gmail.com googlemail.com outlook.com hotmail.com live.com msn.com yahoo.com ymail.com
  icloud.com me.com mac.com aol.com proton.me protonmail.com pm.me hey.com fastmail.com
  zoho.com gmx.com gmx.de gmx.net web.de mail.com yandex.com yandex.ru qq.com 163.com
  126.com naver.com tutanota.com duck.com users.noreply.github.com
  `),
)

/** Registrable domains of public services: a host there keeps its domain. */
export const PUBLIC_DOMAINS = new Set(
  list(`
  github.com githubusercontent.com github.io gitlab.com bitbucket.org google.com
  googleapis.com gstatic.com googleusercontent.com amazonaws.com cloudfront.net
  cloudflare.com workers.dev pages.dev vercel.app vercel.com netlify.app netlify.com
  npmjs.org npmjs.com pypi.org openai.com anthropic.com claude.ai stripe.com slack.com
  discord.com discord.gg docker.io docker.com ghcr.io huggingface.co sentry.io
  linear.app notion.so figma.com supabase.co firebaseio.com herokuapp.com railway.app
  fly.dev render.com microsoft.com azure.com windows.net apple.com ubuntu.com
  debian.org alpinelinux.org nodejs.org python.org golang.org rust-lang.org yarnpkg.com
  onrender.com web.app ngrok.app ngrok.io azurewebsites.net atlassian.net zendesk.com okta.com
  auth0.com bun.sh deno.land debian.net launchpad.net maven.org gradle.org nuget.org packagist.org
  crates.io rubygems.org jsdelivr.net unpkg.com cdnjs.com example.com example.org
  `),
)

/** Second-level labels that are part of a country's public suffix (`co.uk`). */
export const SUFFIX_SECOND = new Set(list('co com org net ac gov edu ne or go'))

/** First names that are common in many countries: such a word in a name is a person. Lowercase. */
export const COMMON_FIRST_NAMES = new Set(
  list(`
  john james michael david robert william richard joseph thomas charles chris
  christopher daniel matthew anthony mark paul steven andrew kevin brian george edward
  ryan jacob gary nicholas nick eric jonathan stephen larry justin scott brandon frank
  benjamin ben gregory samuel sam raymond patrick alexander alex jack dennis jerry tyler
  aaron jose adam henry nathan douglas zachary peter kyle walter ethan jeremy harold
  keith christian roger noah gerald carl terry sean austin arthur lawrence jesse dylan
  bryan joe jordan billy bruce albert willie gabriel logan alan juan wayne roy ralph
  randy eugene vincent russell elijah louis bobby philip johnny mike tom tim dan matt
  rob bob bill jim jeff greg josh jake luke max leo liam oliver lucas mason logan
  mary patricia jennifer linda elizabeth barbara susan jessica sarah karen nancy lisa
  betty margaret sandra ashley kimberly emily donna michelle dorothy carol amanda
  melissa deborah stephanie rebecca sharon laura cynthia kathleen amy shirley angela
  helen anna brenda pamela nicole emma samantha katherine christine debra rachel
  catherine carolyn janet ruth maria heather diane virginia julie joyce victoria olivia
  kelly christina lauren joan evelyn judith megan cheryl andrea hannah martha
  jacqueline frances gloria ann teresa kathryn sara janice jean alice madison doris
  abigail julia judy grace denise amber marilyn beverly danielle theresa sophia marie
  diana brittany natalie isabella charlotte rose alexis kayla kate katie jen jenny
  liz beth meg ellie lily chloe zoe mia ava ella
  mohammed muhammad mohamed ahmed ahmad ali omar hassan hussein ibrahim yusuf youssef
  mustafa khalid karim tariq bilal hamza fatima aisha zainab maryam noor layla
  wei li ming jing yan hui lei jun hao xin hiroshi takeshi kenji yuki haruto sakura
  akira raj rahul amit vikram arjun priya anjali deepak sanjay ravi suresh anil sunil
  neha pooja rohan karan vivek arun kumar
  carlos luis miguel javier pedro pablo diego sofia lucia valentina isabel carmen
  andres fernando jorge manuel alejandro francisco antonio rafael sergio
  pierre jean camille louis antoine nicolas julien hans klaus stefan lukas jonas
  felix sven lars erik anders ivan dmitri olga natasha sergei igor piotr tomasz marta
  kofi kwame amara chidi emeka ngozi
  `),
)

/** Invented people: first names. */
export const FIRST_NAMES = list(`
  Ava Liam Noah Emma Olivia Mateo Sofia Lucas Mia Amara Kenji Priya Arjun Leila Hana
  Yuki Elena Marco Nadia Tomas Ines Diego Camila Rafael Lena Felix Clara Jonas Freya
  Oskar Maya Ravi Anika Kofi Zara Malik Aisha Daniel Grace Henry Julia Leo Nora Owen
  Ruby Samuel Tessa Victor Iris Hugo Adele Bruno Celia Dario Elise Farah Gabriel Helena
  Ivan Jana Kai Lucia Milo Naomi Oliver Paula Quinn Rosa Simon Talia Uma Vera Wesley
  Xavier Yara Zoe Mira Theo Alma Mei Sana Lina Emil Ada Nico Elias Ana Chloe Ethan Isla
  Martin Laura Peter Sara Jakob Nina Anton Eva Selin Omer Jiwoo Minh Thao Rania Idris
`)

/** Invented people: last names. */
export const LAST_NAMES = list(`
  Garcia Nguyen Patel Kim Silva Novak Rossi Becker Lopez Okafor Tanaka Haddad Kowalski
  Jensen Moreau Fischer Romero Costa Sato Ibrahim Larsen Petrov Varga Mendes Duarte
  Keller Brooks Carter Ellis Foster Hayes Hughes Kelly Lambert Marsh Nolan Parker Reyes
  Shaw Turner Walsh Weber Young Bauer Castillo Dubois Eriksen Ferreira Gomez Hoffman
  Iyer Kaur Lindqvist Mehta Nakamura Ortiz Park Rahman Santos Takahashi Ueda Vasquez
  Wagner Yilmaz Zhang Chen Singh Wright Morgan Bennett Price Ward Russo Conti Moretti
  Sousa Aydin Demir Lund Berg Holm Strand Lane Reed Hale Banerjee Rao Joshi Kapoor
  Alvarez Mensah Osei Andersen Lehmann Horvat Marino Svoboda
`)

/** Invented companies, for the domains of work addresses and the names of workspaces. Lowercase. */
export const COMPANIES = list(`
  northwind amberfield ashgrove bluecrest brightfield cedarline clearbrook coldwater
  copperleaf crestview deepwell eastgate elmstead fairhaven foxridge goldcrest
  greenhollow harborview highmark hollowpine ironbridge lakemont larkspur maplecroft
  meridian millbrook northgate oakridge pinecrest quarryhill redfern ridgeway riverstone
  rosewood saltmarsh silverbirch southwick stonebridge summerset tallgrass thornbury
  westbrook whitecliff wildrose willowmere windward brightwave bluepeak clearpath
  everline fernhill lumenworks orbitly tidewater kestrelworks
`)

/** Invented words for the rest of a name, grouped by length so that a name keeps its width. Lowercase. */
export const WORDS = list(`
  ion oak elm fox owl bay sky arc ash ivy jet orb ray sun tea yew zen kit hub gem fig
  apex aqua aura bolt cove dune echo fern flux glow hawk iris jade kite lake leaf lime
  lynx mesa mint moss nova onyx opal palm peak pine plum reed reef rook ruby sage sand
  silk snow star teal tide vale vega wave wren zinc loom beam cask knot lark mill nook
  pike quay rift spur tusk vine wolf axle bark bell coil dawn dusk ford gale glen gulf
  hill isle keel kiln lamp mast
  amber aspen atlas birch blaze brook cedar chalk cider cloud coral crane creek crest
  drift eagle ember fable flint frost grove haven heron ivory kayak lemon lotus lunar
  maple marsh mocha oasis ocean olive orbit otter pearl petal pixel plaza polar prism
  quail quill raven ridge river robin sable shore slate solar spark spire stone storm
  swift terra thorn tiger topaz trail tulip umbra vapor viola wheat comet basil
  anchor arcade autumn beacon breeze bronze canopy canyon carbon castle cobalt copper
  cosmos cotton dahlia falcon fathom garnet harbor hollow indigo island jasper lagoon
  legend magnet marble meadow meteor mirror nectar nimbus nutmeg oxford pebble pepper
  pillar planet quartz rocket salmon sierra signal silver spruce timber tundra turtle
  velvet violet walnut willow zenith zephyr summit osprey quarry aurora
  avocado bramble cascade compass cypress emerald gallery glacier horizon juniper
  kestrel lantern mammoth mustang neptune orchard pelican phoenix rainbow redwood
  saffron sequoia sparrow sunbeam thunder trident voyager whistle wildcat firefly
  monsoon thistle
  blizzard bluebird cardinal chestnut daybreak flamingo foxglove hedgehog ironwood
  keystone lavender magnolia mandarin marigold moonbeam mountain nightjar overland
  pinecone riverbed sapphire seashell skylight snowfall starling tortoise waterway
  windmill
  albatross evergreen sunflower cranberry nightfall starboard waterfall butterfly
  dragonfly honeycomb driftwood moonstone northstar riverside sandstone snowflake
  tangerine whirlwind
  lighthouse wildflower peppermint salamander woodpecker meadowlark silverline
  clearwater greenfield
  thunderbird hummingbird brightwater
`)

// ---------------------------------------------------------------------------
// Whole texts. A text that people wrote (a ticket, a description, an answer
// of a webhook endpoint) is not masked word by word, which would read as
// nonsense: it is replaced by one of these, of the same kind and about the
// same length. They name no person, company or machine.

/** Subjects of support tickets. */
export const SUBJECTS = [
  'Terminal disconnects after a few minutes',
  'Snapshot stuck in pending',
  'Machine does not resume after auto-pause',
  'Question about the monthly invoice',
  'Port preview returns 502',
  'CI job waits a long time for a runner',
  'Cannot open the desktop view',
  'Disk almost full after a restore',
  'Webhook deliveries fail with a timeout',
  'Request for a larger machine size',
  'SSH key not accepted on a new machine',
  'Usage page shows a cost I do not expect',
  'Restore takes much longer than the save',
  'Desktop view stays black after a resume',
  'Two machines share the same name in the list',
  'Private port asks for the token again',
  'Runner does not start for one repository',
  'How do I move a machine to another workspace',
  'Clock is wrong after a long pause',
  'Package mirror is slow since this morning',
  'Request for a longer idle time before a pause',
  'Fork fails with a capacity message',
  'Log view stops after the first lines',
  'Invoice has the wrong company address',
  'Metrics show a gap last night',
  'Copy and paste does not work in the terminal',
  'Volume is read-only on one machine',
  'Email about the spend limit came late',
]

/** After every subject is used once: what a second ticket of the same subject adds. */
export const SUBJECT_ENDINGS = [
  ' (again)', ' since the last update', ' on one machine only', ' in the second workspace',
  ', only in the evening', ' for new members', ', urgent', ' after a restart',
]

/** What an agent typed in a desktop. */
export const TYPED = [
  'npm run dev',
  'git status',
  'python3 main.py',
  'pnpm test --run',
  'ls -la ~/app',
  'make build',
  'docker compose up -d',
  'weekly report',
]

/** Support messages: sentences of a customer, of the support team, and whole short replies. */
export const MESSAGE_SENTENCES: Record<'user' | 'team' | 'short', ReadonlyArray<string>> = {
  user: [
    'Hi team, thanks for the quick help last time.',
    'Since this morning the machine stops responding after a few minutes.',
    'I restarted it twice and the problem came back each time.',
    'The logs show nothing unusual before it happens.',
    'Could you check whether something changed on the host?',
    'It worked fine with the same setup last week.',
    'We use it for our nightly build, so it blocks the team.',
    'I attached the output of the last run.',
    'Let me know if you need more details or access.',
    'Is there a way to get a notification when this happens?',
  ],
  team: [
    'Thanks for the report, we are looking into it now.',
    'We found the cause on our side and rolled out a fix.',
    'Could you try again and tell us if the problem is gone?',
    'The host your machine ran on had a network issue this morning.',
    'We moved the machine to a healthy host; no data was lost.',
    'I am closing this ticket for now; reply to open it again.',
  ],
  short: ['Thanks!', 'Any update?', 'ok, fixed', 'Still happening.', 'Thanks, that worked.', 'Please close this.', 'Works now, thanks.'],
}

/** Descriptions, by what they describe. */
export const DESCRIPTIONS: Record<'hook' | 'image' | 'other', ReadonlyArray<string>> = {
  hook: [
    'Alerts for the on-call channel',
    'State changes for the build dashboard',
    'Events for the internal status page',
    'Notifications for the release team',
    'Sync of machine events to the data warehouse',
    'Machine errors to the incident tool',
    'Copy of every event for the audit log',
    'Pause and resume events for the cost report',
    'Snapshot results for the backup check',
    'Test endpoint for the new integration',
    'Mirror of the production events',
  ],
  image: [
    'Nightly image with the toolchain',
    'Base image for preview machines',
    'Clean image after the last upgrade',
    'Image with the test databases loaded',
    'Starting point for new team members',
    'Copy from before the large migration',
    'Image with the browsers for the tests',
    'State after the first full import',
    'Smaller image for the short jobs',
    'Known good state from last month',
  ],
  other: [
    'Bot that posts build results to chat',
    'Integration for the deploy pipeline',
    'Internal tool for the support team',
    'Reports for the weekly review',
    'Helper for new team members',
    'Command line access for the build machines',
    'Assistant that sorts incoming requests',
  ],
}

/** Answers of webhook endpoints that are plain text. */
export const RESPONSES = [
  'OK',
  'accepted',
  'Event received',
  'queued for processing',
  'Thanks, the event was stored',
  'rate limit reached, retry later',
  'invalid signature',
  'service temporarily unavailable',
]

/**
 * Invented URLs, by what the URL is for: `{co}` is an invented company with its
 * domain ending, `{hex8}` … `{hex24}` keyed hex digits.
 */
export const URL_SHAPES: Record<string, ReadonlyArray<string>> = {
  hook: [
    'https://hooks.{co}/instabox',
    'https://api.{co}/webhooks/instabox',
    'https://{co}/api/hooks/{hex12}',
    'https://events.{co}/v1/ingest/{hex16}',
    'https://ops.{co}/integrations/instabox/{hex8}',
    'https://hooks.{co}/services/{hex24}',
  ],
  callback: ['https://app.{co}/oauth/callback', 'https://{co}/auth/callback', 'https://login.{co}/callback/instabox'],
  site: ['https://www.{co}', 'https://{co}', 'https://app.{co}'],
  metadata: ['https://{co}/.well-known/oauth-client.json', 'https://app.{co}/oauth/client-metadata.json'],
  file: ['https://files.{co}/exports/{hex16}.tar.zst', 'https://storage.{co}/backups/{hex12}.tar.zst'],
  link: ['https://{co}/docs/{hex8}', 'https://www.{co}/notes/{hex8}', 'https://wiki.{co}/pages/{hex12}'],
}
