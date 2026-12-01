# ACIS Datasets

This folder contains the data used by **ACIS (Adaptive Career Intelligence System)**. The goal of these datasets is to help students explore different career options, understand their interests and skills, find learning resources, and discover possible education and career paths.

The dataset covers a wide range of fields, including technology, engineering, science, arts, design, business, finance, healthcare, law, education, media and social impact. It also includes information relevant to the Indian education system, such as entrance exams, degree options, school streams and career pathways.

## What's inside?

| File | Description |
|---|---|
| `careers.json` | Career information, including required skills, interests, aptitudes, personality traits and education paths. |
| `skills.csv` | Skills across different categories. |
| `degrees.csv` | Degrees, education routes and related entrance exams. |
| `resources.csv` | Learning resources students can use to develop their skills. |
| `project_ideas.csv` | Project ideas linked to careers and skills. |
| `opportunities.csv` | Opportunities such as scholarships, internships, research programmes and competitions. |
| `market_updates.csv` | Articles and reports related to education and career trends. |
| `sources.json` | Sources used to collect the dataset information. |
| `feeds.json` | RSS/Atom feeds used for fetching updates. Currently empty because the feeds have not been tested yet. |

## Careers covered

The dataset includes careers from different areas so students can explore options beyond just computer science.

- **Technology:** Software development, AI/ML, cybersecurity, web development, mobile development, cloud, data engineering and game development.
- **Engineering:** Mechanical, civil, electrical, aerospace, robotics, biomedical, chemical, electronics and other engineering fields.
- **Science and research:** Biotechnology, physics, chemistry, agriculture, environmental science, forensic science, pharmacy and research.
- **Mathematics and statistics:** Data science, statistics, mathematics, economics and actuarial science.
- **Arts and design:** Architecture, graphic design, UI/UX, animation, fashion, interior design, filmmaking, photography and fine arts.
- **Business and finance:** CA, financial analysis, marketing, HR, entrepreneurship, consulting, product management and banking-related careers.
- **Healthcare:** Medicine, dentistry, nursing, physiotherapy, nutrition, veterinary science and sports science.
- **Education and social impact:** Teaching, psychology, public health, social work, policy, urban planning, NGOs and inclusive education.
- **Media and communication:** Journalism, writing, editing, advertising, public relations, communications and translation.
- **Law and public service:** Law, corporate law, judiciary, company secretary and civil services.

## Dataset expansion

The dataset was expanded on **1 December 2026** to include more careers and opportunities relevant to students in India.

The expansion added:

- 21 careers
- 28 skills
- 28 degree and education routes
- 28 learning resources
- 38 project ideas
- 16 sources
- 4 opportunities
- 2 market updates

New areas include performing arts, banking, taxation, agribusiness, food technology, media, industrial design, counselling, psychology, supply chain, education technology, forestry, renewable energy, medical specialisations and research.

The original dataset was preserved, and the new records were added without replacing the existing ones.

## Additional datasets

Some additional files have also been included to support future features and improvements in ACIS.

| File | Description |
|---|---|
| `exams.csv` | Entrance exams and examination bodies |
| `school_streams.csv` | Possible pathways from Class 10 to Class 12 streams, degrees and careers |
| `institutions.csv` | Colleges and educational institutions |
| `career_pathways.csv` | Connections between careers, degrees and entrance exams |
| `stage_guidance.csv` | Guidance for students at different stages of career exploration |
| `career_progression.csv` | Example career growth from entry-level to senior roles |
| `salary_bands_illustrative.csv` | Example salary ranges for different career fields |
| `opportunity_leads_unverified.csv` | Opportunities that still need to be checked before use |

These supplementary files are not currently loaded by the existing dataset loader.

## Data verification

Some of the data has been checked using official sources, while other information still needs to be verified.

- Opportunities and market updates were reviewed from their sources where possible.
- Resource links have not all been individually checked.
- Entrance exam information is based on the Indian education system, but eligibility and exam patterns may change.
- Institution links have not all been verified.
- Career progression and salary ranges are illustrative and should not be treated as official statistics.
- Opportunities in the unverified leads file should be checked manually before being shown to students.

The dataset is intended to support career exploration and guidance. Students should always check official websites before making decisions about admissions, exams, scholarships or applications.

## How to load the datasets

### Using Docker

After replacing the dataset folder, rebuild and start the containers:

```bash
docker compose up --build -d
```

The datasets are copied into the backend image, so rebuilding is required for the changes to take effect.

### Manual setup

From the project root, run:

```bash
python scripts/seed.py
```

The seed script can be run more than once. It updates existing records and adds new ones without deleting students' existing data.

## Adding new data

When adding new careers, skills, degrees, resources or opportunities, make sure the records are connected using the correct slugs.

For opportunities, check the official page before adding the information. For resources and institutions, verify links whenever possible.

The aim is to keep the dataset useful, diverse and up to date as ACIS continues to grow.