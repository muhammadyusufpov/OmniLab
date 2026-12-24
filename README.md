# OmniLab

OmniLab builds virtual labs for STEM learning. Chemistry is the first lab available today.

[Visit OmniLab](https://omnilab.ink/) · [Open the chemistry lab](https://omnilab.ink/lab/) · [Read the chemistry guides](https://omnilab.ink/guides/)

![Illustrative OmniLab chemistry lab with a liquid-filled Erlenmeyer flask and an educational neutralization result](docs/images/omnilab-chemistry-lab.png)

*Illustrative preview based on the lab interface. The flask rendering is not a measured simulation.*

## What you can do

- Use the chemistry workspace in a browser, including as a guest.
- Choose chemicals, glassware, and other apparatus for supported experiments.
- Review educational reaction results, equations, observations, and safety guidance.
- Follow guided experiments and read the chemistry guides.
- Sign in to save and reopen experiments in the Experiment Notebook.
- Ask the optional AI study assistant a chemistry question when a Groq or OpenRouter model is available.

OmniLab supports a defined set of educational chemistry models. Results are learning aids, not verified simulations. They can be incomplete and do not replace instructor supervision or physical lab safety rules.

## Run locally

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver
```

Open `http://127.0.0.1:8000/` or `http://127.0.0.1:8000/lab/`.

For production, set `OMNILAB_DJANGO_SECRET_KEY` in protected environment settings. See [.env.example](.env.example) and the [deployment guide](docs/deployment.md) for the other settings and deployment steps. Set `GROQ_API_KEY`, `OPENROUTER_API_KEY`, or both to enable the optional chat. The model picker shows configured provider models.

## Tests

```bash
python manage.py test
```

## License

OmniLab source code is licensed under the [Apache License 2.0](LICENSE). Third-party images and other media retain their own terms; see the credits in `static/images/reference-photos/`.

## Trademark

The OmniLab name and logo identify this project. The software license does not grant permission to use them in a way that suggests OmniLab's endorsement.
