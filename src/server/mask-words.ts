// The word lists of the name mask (src/server/mask.ts). They are general:
// common words of infrastructure and public names, which stay as they are,
// and invented words, people and companies, which replace the real ones.
// Nothing here comes from an account.

const list = (s: string) => s.trim().split(/\s+/)

/** Words that say what a thing is, not whose it is: they stay. Lowercase. */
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
  debian.org alpinelinux.org nodejs.org python.org golang.org rust-lang.org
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
  ],
  image: [
    'Nightly image with the toolchain',
    'Base image for preview machines',
    'Clean image after the last upgrade',
    'Image with the test databases loaded',
    'Starting point for new team members',
  ],
  other: [
    'Bot that posts build results to chat',
    'Integration for the deploy pipeline',
    'Internal tool for the support team',
    'Reports for the weekly review',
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
