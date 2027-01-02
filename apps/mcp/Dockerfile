# Mesma base e mesmos pacotes do MCP em uso hoje; nada alem deles.
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir --no-deps -r requirements.txt && pip check
# So os arquivos necessarios, pelo nome: um .env local nunca entra na imagem.
COPY *.py ./
COPY catalogo ./catalogo
COPY testes ./testes
# O volume novo de /dados herda este dono; sem gravar aqui, toda alteracao e recusada.
RUN install -d -o nobody -g nogroup -m 750 /dados
USER nobody
EXPOSE 8000
CMD ["python", "servidor.py"]
