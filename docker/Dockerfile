# Helper 智能提醒系统 - Linux 运行环境
# 与生产 Linux 保持一致：GNU coreutils / bash 5 / flock / ps -eo / lsof / mysqldump
FROM node:20-bookworm-slim

ENV TZ=Asia/Shanghai \
    LANG=C.UTF-8 \
    DEBIAN_FRONTEND=noninteractive

# util-linux: flock（daemon.sh / reminder_daemon.sh 单实例锁）
# procps: ps -eo（daemon.sh / watchdog.sh 多实例检测）
# lsof: start_web.sh / watchdog.sh 端口探测
# default-mysql-client: backup_mysql*.sh、初始化种子库
# jq: watchdog.sh / 脚本内 JSON 处理
RUN apt-get update -qq \
    && apt-get install -y -qq --no-install-recommends \
        bash \
        ca-certificates \
        coreutils \
        curl \
        default-mysql-client \
        jq \
        lsof \
        procps \
        python3 \
        python3-pip \
        tzdata \
        util-linux \
        xxd \
    && apt-get upgrade -y -qq --no-install-recommends \
    && npm install -g --no-fund --no-audit npm@11 \
    && pip3 install --no-cache-dir --break-system-packages lunar-python \
    && ln -snf /usr/share/zoneinfo/Asia/Shanghai /etc/localtime \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY . /app

# 源码以 compose 卷挂载为准；镜像内保留一份快照，便于脱离挂载单独运行
EXPOSE 9527 3001
CMD ["bash", "/app/docker/entrypoint.sh"]
