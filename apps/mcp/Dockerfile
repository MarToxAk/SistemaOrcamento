# Mesma base e mesmos pacotes do MCP em uso hoje; nada alem deles.
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir --no-deps -r requirements.txt && pip check
# So os arquivos necessarios, pelo nome: um .env local nunca entra na imagem.
COPY *.py ./
COPY catalogo ./catalogo
COPY testes ./testes
USER nobody
EXPOSE 8000
CMD ["python", "servidor.py"]
