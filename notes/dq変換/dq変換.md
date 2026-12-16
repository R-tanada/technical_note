---
title: dq変換の基本
category: モーター制御
date: 2026-12-15
description: 三相交流をdq軸へ変換
tags: [dq変換, Park変換, PMSM, FOC]
export_on_save:
  html: true
html:
  offline: true
---

# dq変換の基本

三相交流の電流や電圧を扱うとき、**Clarke変換**で三相の値を固定座標のαβ成分にし、続けて**Park変換**で回転座標のdq成分に変換できます。電気角に同期した座標を選ぶと、定常状態の正弦波をほぼ一定値として扱えるため、モーター制御でよく使われます。

## 座標のイメージ

![αβ固定座標とdq回転座標](images/dq-frame.svg)

αβ軸は固定され、dq軸は電気角 $\theta$ だけ回転します。ここではd軸をα軸から反時計回りに回し、q軸をd軸から反時計回りに90°とします。

## abcからαβ0への変換（Clarke変換）

以下は振幅不変（amplitude-invariant）、相順a-b-cのClarke変換です。

$$
\begin{aligned}
\alpha &= \frac{2}{3}\left(a - \frac{1}{2}b - \frac{1}{2}c\right) \\
\beta &= \frac{2}{3}\left(\frac{\sqrt{3}}{2}\right)(b-c) \\
0 &= \frac{1}{3}(a+b+c)
\end{aligned}
$$

$$
\alpha = \frac{2}{3}\left(a - \frac{1}{2}b - \frac{1}{2}c\right)
$$

三相平衡で零相成分がないときは $0=0$ となり、αβの2成分で表せます。

## αβからdqへの変換（Park変換）

$$
q = -\alpha\sin\theta + \beta\cos\theta
$$

$$
\begin{aligned}
d &= \alpha\,\cos\theta + \beta\,\sin\theta \\
q &= -\alpha\,\sin\theta + \beta\,\cos\theta
\end{aligned}
$$

$$
\begin{aligned}
d &= \alpha\,\cos\theta + \beta\,\sin\theta \\
&= -\alpha\,\sin\theta + \beta\,\cos\theta + \beta\,\cos\theta
\end{aligned}
$$


行列では、次の変換です。

$$
\begin{bmatrix} d \\ q \end{bmatrix}
=
\begin{bmatrix} \cos\theta & \sin\theta \\ -\sin\theta & \cos\theta \end{bmatrix}
\begin{bmatrix} \alpha \\ \beta \end{bmatrix}
$$

## 文字式の分数

分数は文中にも置けます。例えば $\frac{x+1}{y-2}$ のように書けます。\
これはどうかな

独立した行に置く場合は次のように書きます。

$$
\frac{x+1}{y-2}
$$

## 計算例

Park変換だけを見るため、Clarke変換後の値を $\alpha=3\,\mathrm{A}$、$\beta=4\,\mathrm{A}$ と仮定し、電気角を $\theta=30^\circ=\frac{\pi}{6}$ とします。上のClarke変換に代入した結果ではありません。

```text
d = 3 cos 30° + 4 sin 30°
  = 3 × 0.866 + 4 × 0.5
  ≈ 4.60 A

q = −3 sin 30° + 4 cos 30°
  = −3 × 0.5 + 4 × 0.866
  ≈ 1.96 A
```

この定義では、$\theta=0$ のとき $d=\alpha$、$q=\beta$ です。変換後もベクトルの大きさは変わりません。

## Pythonで計算する

角度はラジアンで計算するため、度から変換して関数に渡します。

```python
import math

def park(alpha, beta, theta):
    d = alpha * math.cos(theta) + beta * math.sin(theta)
    q = -alpha * math.sin(theta) + beta * math.cos(theta)
    return d, q

print(park(3.0, 4.0, math.radians(30)))
```

## 逆変換

制御器で求めたdq指令を固定座標へ戻すときは、逆Park変換を使います。

$$
\begin{aligned}
\alpha &= d\,\cos\theta - q\,\sin\theta \\
\beta &= d\,\sin\theta + q\,\cos\theta
\end{aligned}
$$

## 実装時に確認すること

- **角度の単位:** 三角関数には通常ラジアンを渡します。センサーから度で得た値は変換します。
- **角度の基準と符号:** d軸の向き、回転方向、相順によって式の符号が変わります。制御器の定義を確認します。
- **変換のスケーリング:** 振幅不変と電力不変では係数が異なります。変換式とトルク式で規約を揃えます。
- **電気角:** PMSMでは一般に $\theta_e=p\theta_m$（極対数を $p$、機械角を $\theta_m$ とする）です。

## 参考

- [Microchip: Park Transformation](https://onlinedocs.microchip.com/oxy/GUID-69278EBA-9F00-4CEE-8103-2998236856BD-en-US-2/GUID-E2A5F9A6-4D58-48EC-9935-6E24D8D78485.html)
- [MathWorks: Clarke and Park Transforms](https://www.mathworks.com/discovery/clarke-and-park-transforms.html)
