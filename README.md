# auth_package

Фреймворко-независимая библиотека JWT-авторизации для Node.js, NestJS и Bun.

Библиотека берёт на себя подпись JWT, верификацию и ротацию refresh-токенов. Она **не зависит** ни от конкретной базы данных, ни от библиотеки хэширования паролей — вместо этого определяет интерфейсы (`ITokenRepository`, `IUserRepository`, `IPasswordHasher`), которые вы реализуете в своём проекте.

## Как это работает

```
AuthController
  ├── TokenController          — подпись / верификация / ротация JWT
  │     └── ITokenRepository  — вы реализуете: сохранение / поиск / удаление refresh-токенов
  ├── IUserRepository          — вы реализуете: поиск пользователя по email или id
  └── IPasswordHasher          — вы реализуете: хэширование / проверка паролей
```

Access-токены **stateless** — для их верификации нужен только JWT-секрет. Refresh-токены хранятся в базе данных и поддерживают ротацию: при каждом обновлении старый токен отзывается и выдаётся новая пара.

## Установка

```bash
npm install auth_package
# или
pnpm add auth_package
# или
bun add auth_package
```

## Быстрый старт

### 1. Реализуйте интерфейсы

Библиотека ничего не знает о вашей базе данных. Вы реализуете три интерфейса и передаёте их при инициализации.

**ITokenRepository** — хранит refresh-токены:

```typescript
import type { ITokenRepository, StoredRefreshToken } from 'auth_package';
import { PrismaClient } from '@prisma/client';

export class PrismaTokenRepository implements ITokenRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async saveRefreshToken(userId: string, token: string, expiresAt: Date): Promise<void> {
    await this.prisma.refreshToken.create({ data: { userId, token, expiresAt } });
  }

  async findRefreshToken(token: string): Promise<StoredRefreshToken | null> {
    return this.prisma.refreshToken.findUnique({ where: { token } });
  }

  async deleteRefreshToken(token: string): Promise<void> {
    await this.prisma.refreshToken.delete({ where: { token } });
  }

  async deleteAllUserTokens(userId: string): Promise<void> {
    await this.prisma.refreshToken.deleteMany({ where: { userId } });
  }
}
```

**IUserRepository** — осуществляет поиск пользователей:

```typescript
import type { IUserRepository, StoredUser } from 'auth_package';

export class PrismaUserRepository implements IUserRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findByEmail(email: string): Promise<StoredUser | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }

  async findById(id: string): Promise<StoredUser | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }
}
```

**IPasswordHasher** — хэширует и проверяет пароли:

```typescript
import type { IPasswordHasher } from 'auth_package';
import bcrypt from 'bcrypt';

export class BcryptHasher implements IPasswordHasher {
  async hash(password: string): Promise<string> {
    return bcrypt.hash(password, 10);
  }

  async verify(password: string, hash: string): Promise<boolean> {
    return bcrypt.compare(password, hash);
  }
}
```

### 2. Соберите всё вместе

```typescript
import { TokenController, AuthController } from 'auth_package';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const tokenController = new TokenController(
  new PrismaTokenRepository(prisma),
  {
    secret: process.env.JWT_SECRET!,
    accessTokenExpiry: '15m',
    refreshTokenExpiry: '7d',
  },
);

const auth = new AuthController(
  tokenController,
  new PrismaUserRepository(prisma),
  new BcryptHasher(),
);
```

### 3. Используйте в маршрутах

```typescript
// Вход — возвращает access + refresh токены
const tokens = await auth.login('user@example.com', 'password');

// Верификация access-токена — возвращает { userId, ...payload }
const payload = await auth.verifyAccess(tokens.accessToken);

// Ротация refresh-токена — отзывает старый, возвращает новую пару
const newTokens = await auth.refresh(tokens.refreshToken);

// Выход — отзывает refresh-токен в БД
await auth.logout(tokens.refreshToken);
```

## Интеграция с NestJS

Создайте модуль, который предоставляет контроллеры через NestJS DI:

```typescript
// auth.module.ts
import { Module } from '@nestjs/common';
import { TokenController, AuthController } from 'auth_package';
import { PrismaTokenRepository } from './prisma-token.repository';
import { PrismaUserRepository } from './prisma-user.repository';
import { BcryptHasher } from './bcrypt.hasher';

@Module({
  providers: [
    {
      provide: TokenController,
      useFactory: (tokenRepo: PrismaTokenRepository) =>
        new TokenController(tokenRepo, {
          secret: process.env.JWT_SECRET!,
          accessTokenExpiry: '15m',
          refreshTokenExpiry: '7d',
        }),
      inject: [PrismaTokenRepository],
    },
    {
      provide: AuthController,
      useFactory: (
        tokenController: TokenController,
        userRepo: PrismaUserRepository,
        hasher: BcryptHasher,
      ) => new AuthController(tokenController, userRepo, hasher),
      inject: [TokenController, PrismaUserRepository, BcryptHasher],
    },
    PrismaTokenRepository,
    PrismaUserRepository,
    BcryptHasher,
  ],
  exports: [AuthController, TokenController],
})
export class AuthModule {}
```

Затем внедрите в ваш NestJS-сервис или контроллер:

```typescript
import { Injectable } from '@nestjs/common';
import { AuthController } from 'auth_package';

@Injectable()
export class UserService {
  constructor(private readonly auth: AuthController) {}

  async login(email: string, password: string) {
    return this.auth.login(email, password);
  }
}
```

## Справочник API

### `TokenController`

| Метод | Сигнатура | Описание |
|---|---|---|
| `createAccessToken` | `(payload: TokenPayload) => Promise<string>` | Подписывает новый access-токен |
| `createRefreshToken` | `(userId: string) => Promise<string>` | Подписывает и сохраняет refresh-токен в БД |
| `updateToken` | `('access', token) => Promise<string>` | Выдаёт новый access-токен по валидному refresh-токену |
| `updateToken` | `('refresh', token) => Promise<TokenPair>` | Ротирует refresh-токен, возвращает новую пару |
| `verifyAccess` | `(token: string) => Promise<TokenPayload>` | Проверяет подпись и срок действия access-токена |
| `revokeRefreshToken` | `(token: string) => Promise<void>` | Удаляет refresh-токен из БД |
| `setExpireTime` | `(duration: string) => Date` | Преобразует `"7d"` / `"15m"` в абсолютную дату `Date` |

### `AuthController`

| Метод | Сигнатура | Описание |
|---|---|---|
| `login` | `(email, password) => Promise<TokenPair>` | Проверяет учётные данные, возвращает пару токенов |
| `logout` | `(refreshToken) => Promise<void>` | Отзывает refresh-токен |
| `refresh` | `(refreshToken) => Promise<TokenPair>` | Ротирует refresh-токен, возвращает новую пару |
| `verifyAccess` | `(accessToken) => Promise<TokenPayload>` | Верифицирует access-токен |

### `TokenControllerConfig`

| Поле | Тип | Пример | Описание |
|---|---|---|---|
| `secret` | `string` | `"my-secret"` | Секрет HMAC-подписи, рекомендуется минимум 32 символа |
| `accessTokenExpiry` | `string` | `"15m"` | Время жизни access-токена |
| `refreshTokenExpiry` | `string` | `"7d"` | Время жизни refresh-токена |

Формат длительности: `{число}{единица}`, где единица — `s` (секунды), `m` (минуты), `h` (часы), `d` (дни).

### Интерфейсы

```typescript
interface ITokenRepository {
  saveRefreshToken(userId: string, token: string, expiresAt: Date): Promise<void>;
  findRefreshToken(token: string): Promise<{ userId: string; expiresAt: Date } | null>;
  deleteRefreshToken(token: string): Promise<void>;
  deleteAllUserTokens(userId: string): Promise<void>;
}

interface IUserRepository {
  findByEmail(email: string): Promise<StoredUser | null>;
  findById(id: string): Promise<StoredUser | null>;
}

interface IPasswordHasher {
  hash(password: string): Promise<string>;
  verify(password: string, hash: string): Promise<boolean>;
}
```

## Схема работы с токенами

```
Вход:
  POST /login → auth.login(email, password)
    → проверка пользователя в БД
    → выдача accessToken (JWT, stateless)
    → выдача refreshToken (JWT, сохраняется в БД)
    → возврат { accessToken, refreshToken }

Защищённый маршрут:
  GET /me → auth.verifyAccess(accessToken)
    → проверка подписи JWT + срока действия
    → возврат payload { userId, ... }

Обновление токенов:
  POST /refresh → auth.refresh(refreshToken)
    → проверка подписи JWT
    → проверка наличия токена в БД (не отозван)
    → удаление старого refresh-токена
    → выдача нового accessToken + refreshToken
    → возврат { accessToken, refreshToken }

Выход:
  POST /logout → auth.logout(refreshToken)
    → удаление refresh-токена из БД
```

## Требования

- Node.js 18+ или Bun 1+
- Любая база данных (вы предоставляете реализацию репозитория)
