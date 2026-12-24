# Plan for the cloud server

24 December 2026. Nothing here has been bought, set up or published. Prices were read through a web search,
because the providers' own pages could not be opened from the build machine: check them before paying.
Rupee figures use 92.4 to the dollar and include 18% GST. DigitalOcean and E2E both offer servers in India.

## The recommendation

One DigitalOcean server in Bangalore, with an encrypted copy every hour at E2E Networks in Delhi or Chennai.
Start with one school as a trial and make the server larger only when the trial shows it is needed.

- The price is fixed and includes 4,000 GiB of traffic a month, which matters once classes use the camera.
- **To confirm before paying E2E:** that its storage is "S3 compatible" and its address. No page saying so could be found from
  here, so the kit asks for the address. Any S3 compatible storage in India will do.
- The boards stay in India, and so does the second copy, with another company in another city.
- Bright Board runs there as it is: one program and one folder of data. No separate database to pay for.

## What it costs a month

| | Trial: one school | Several schools |
|---|---|---|
| Server, Bangalore | $24 (2 processors, 4 GB) | $48 (4 processors, 8 GB, 160 GB disk) |
| Provider's daily backup, 30% | $7.20 | $14.40 |
| Second copy at E2E, up to 250 GB | Rs 625 | Rs 625 |
| **Together, with GST** | **about Rs 4,150** | **about Rs 7,550** |

Extra, only if wanted:

- Camera and microphone between a school and homes need a relay. The boards, chat, polls and attendance do not.
  A small second server is enough to start: about $12 (Rs 1,300 with GST), price to be confirmed.
- Email for invitations: use BrainADZ's own mail account, or Amazon SES at about $0.10 for 1,000 emails.
- The web address: free if it is part of a domain BrainADZ already has, such as board.your-domain.

Not priced: anyone's time to look after the server, a legal review, an outside security test, and Astra's AI model,
which needs a stronger server of its own.

## The other hosts

| Host | Similar server | A month, before GST | Why not first |
|---|---|---|---|
| E2E Networks, Delhi or Chennai | 4 processors, 8 GB, 100 GB | Rs 3,422 | Billed in rupees, the best second choice. Traffic is Rs 3 a GB, so classes with the camera cost more |
| Amazon Lightsail, Mumbai | 2 processors, 8 GB, 160 GB | $44, about Rs 4,070 | Fewer processors, and Mumbai has half the usual traffic |
| Hostinger, Mumbai | KVM 4 | Rs 1,099, then about Rs 2,399 | Cheapest, but paid two years ahead and it more than doubles on renewal |

## To fix in Bright Board first

1. **Done in 0.19.0: automatic saves took far too much space.** Each file is now sent and stored once, and after that only
   the writing goes up, at most every 10 seconds. Old versions thin out by themselves. Measured with a small 39 KB book: two later saves sent
   2.3 KB together, where each used to send the whole book.
2. **Done in 0.20.0: the backup copied everything every night.** It now sends only what is new, encrypted on the server
   before it leaves, every hour. Measured: 6.7 MB sent after adding a 6 MB picture, nothing when nothing changed.
3. **Done in 0.20.0: a setup kit.** One file installs Bright Board, https, a firewall, a restart after a fault, the backup,
   warnings by email and an update that undoes itself. How to use it: `docs/setup.md`, On a server on the internet.

## The steps

| | What happens | Who | Working time |
|---|---|---|---|
| 1 | Fix saving and backup, and test them with large books | Claude | Done |
| 2 | Write the setup kit and test it on a clean Linux system here | Claude | Done, on Ubuntu 24.04 and 26.04 |
| 3 | Open the DigitalOcean and E2E accounts, pay, choose the web address | BrainADZ | about an hour, plus their checks |
| 4 | Run the kit and point the web address at the server | BrainADZ, step by step with Claude | about an hour |
| 5 | Restore a backup onto an empty server, to prove it works | Both | about an hour |
| 6 | Trial with five teachers, real panels and real internet cuts | One school | two weeks |
| 7 | Decide: open to more schools, or put right what the trial found | BrainADZ | |

Passwords and keys are typed by BrainADZ into the provider's site or the server. They never go into the chat or the code.

## How much one server carries

Measured on a computer with 4 processors: 340 people signing in at once and 300 in one class, using under 200 MB of
memory. That was people and server on the same machine, over no real internet. Several schools on one server has not been
tested. Bright Board does most of its work on one processor, so when it is full a second server for the next schools
helps more than a bigger one. A large customer can have a server alone.

## What can go wrong

| If | Then |
|---|---|
| The internet at a school fails | Teachers carry on; boards go up when it returns. Tested in the browser, not yet at a school |
| The server fails | The same for teachers. Live classes stop. A new server is made from the last backup |
| The last backup is an hour old | Boards saved since then go back up by themselves from the devices that wrote them. Tested here with two devices and a restored server. Attendance, chat, plans and new people from that hour are lost |
| The whole server is off | It cannot say so itself. A watching service outside has to be set up in step 4 |
| A secret is lost | Two-step sign-in and drive connections must be set up again. Keep the server's secret in a password manager |

## Children's data

India's DPDP rules allow schools to use children's data for teaching without separate consent from parents, within
conditions. Commentators say this does not clearly cover a company that supplies the school. The main duties appear to
begin around May 2027. Before real pupils are added, a lawyer should confirm this and write the agreement between BrainADZ
and a school. The trial can use teachers alone, or pupils' numbers in place of names.

## Prices from

- DigitalOcean: https://www.digitalocean.com/pricing/droplets and, for the $24 size,
  https://www.fluence.network/blog/digitalocean-droplets-vs-fluence/ (one source there also gives another figure; check it)
- E2E Networks: https://www.e2enetworks.com/pricing
- Amazon Lightsail: https://docs.aws.amazon.com/lightsail/latest/userguide/amazon-lightsail-bundles.html
- Hostinger: https://zoutons.com/news/hostinger-renewal-price-december-2026 and https://www.hostinger.com/in/vps-hosting
- Amazon SES: https://aws.amazon.com/ses/pricing/
- Children's data: https://www.dpdpa.com/schedule/schedule4.html and https://www.storyboard18.com/digital/dpdp-rules-carve-out-key-exemptions-for-healthcare-providers-schools-and-childcare-services-processing-childrens-data-84208.htm
