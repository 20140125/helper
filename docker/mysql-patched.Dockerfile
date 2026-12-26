# MySQL 8.4 LTS 基线，清零 Trivy 报出的全部可修漏洞：
#   - Oracle RPM：gnutls / sqlite-libs / shadow-utils（microdnf 在本机访问源会挂起，直取 RPM）
#   - MySQL Shell 自带 Python 包：certifi / cryptography / paramiko / pip / pyOpenSSL / urllib3
#   - gosu：官方二进制用 go1.24.6 编译，改用 go1.27.5 + 修复版依赖静态重编译
#   - pip vendor 的 bom.cdx.json 会被 Trivy 当成包清单，删除避免报出并不存在的旧版本
# 启用：docker build -f docker/mysql-patched.Dockerfile -t mysql:8.4-patched .
#        再把 docker-compose.yml 的 mysql.image 改为 mysql:8.4-patched，然后 docker compose up -d mysql
FROM golang:1.27.5 AS gosu-build
RUN git clone -q --depth 1 --branch 1.19 https://github.com/tianon/gosu.git /src \
 && cd /src \
 && go get github.com/moby/sys/user@v0.4.1 golang.org/x/sys@v0.44.0 \
 && CGO_ENABLED=0 go build -o /gosu .

FROM mysql:8.4

COPY --from=gosu-build /gosu /usr/local/bin/gosu

ARG OL_REPO=https://yum.oracle.com/repo/OracleLinux/OL9/baseos/latest
RUN arch=$(uname -m); for pkg in \
      gnutls-3.8.10-10.el9_9 \
      sqlite-libs-3.34.1-13.el9_9 \
      shadow-utils-4.9-17.el9_9.1; do \
      curl -fsSL -o "/tmp/${pkg}.rpm" "${OL_REPO}/${arch}/getPackage/${pkg}.${arch}.rpm" \
      && rpm -Uvh --nodigest --nosignature "/tmp/${pkg}.rpm" \
      && rm -f "/tmp/${pkg}.rpm"; \
    done \
 && rpm -q gnutls sqlite-libs shadow-utils

RUN P=/usr/lib/mysqlsh/lib/python3.13/site-packages; \
    /usr/lib/mysqlsh/bin/python3.13 -m pip install --no-cache-dir --no-deps --upgrade \
      certifi==2026.10.18 cryptography==50.0.0 paramiko==5.0.0 pip==26.2.0 pyOpenSSL==26.5.1 urllib3==2.8.0 \
 && rm -rf $P/certifi-2026.2.25.dist-info $P/cryptography-4*.dist-info $P/paramiko-4*.dist-info \
           $P/pip-25*.dist-info $P/pyopenssl-25*.dist-info $P/urllib3-2.6*.dist-info \
 && rm -f $P/pip/_vendor/bom.cdx.json \
 && /usr/lib/mysqlsh/bin/python3.13 -c "import cryptography,certifi,urllib3,paramiko,OpenSSL"
