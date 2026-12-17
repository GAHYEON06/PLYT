# 로컬 데이터

서버의 첫 번째 인수로 실행 루트를 지정한다. 생략하면 현재 디렉터리 아래 data/plyt.sqlite를 사용한다. 초기 관리자 등록 키는 data/owner-setup-key.txt에 보관한다. 이 디렉터리는 커밋하거나 공유하지 않는다.

PostgreSQL 전환 전까지 SQLite를 사용한다. database/migrations와 database/seed는 향후 PostgreSQL용이며 현재 자동으로 실행되는 SQL은 없다.
