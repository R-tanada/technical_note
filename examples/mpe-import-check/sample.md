---
title: デザイン確認ノート
export_on_save:
  html: true
html:
  offline: true
---

@import "../../assets/css/note-shared-demo.css"
@import "../../assets/js/note-code-copy.js"

[← 技術ノート一覧へ](../../index.html)

# dq変換

三相交流の電流を回転座標上の成分に変換します。モーター制御で使う座標変換の基本を整理します。

## 概要

Clarke変換で三相の電流を $\alpha\beta$ 成分に変換し、Park変換で $dq$ 成分を求めます。電気角を $\theta$ とします。

> 座標系を回転させても、理想的な回転行列ではベクトルの大きさは変わりません。

## Clarke変換

振幅不変の定義を使うと、次のように表せます。

$$
\begin{aligned}
\alpha &= \frac{2}{3}\left(a-\frac{1}{2}b-\frac{1}{2}c\right) \\
\beta &= \frac{2}{3}\left(\frac{\sqrt{3}}{2}\right)(b-c) \\
0 &= \frac{1}{3}(a+b+c)
\end{aligned}
$$

## Park変換

回転行列を使うと、$d$ 軸と $q$ 軸の成分は次の式になります。

$$
\begin{bmatrix}d\\q\end{bmatrix}
=
\begin{bmatrix}\cos\theta & \sin\theta \\ -\sin\theta & \cos\theta\end{bmatrix}
\begin{bmatrix}\alpha\\\beta\end{bmatrix}
$$

$$
\begin{aligned}
d &= \alpha\cos\theta+\beta\sin\theta \\
q &= -\alpha\sin\theta+\beta\cos\theta
\end{aligned}
$$

## 計算例

$\alpha=3\,\mathrm{A}$、$\beta=4\,\mathrm{A}$、$\theta=30^\circ$ とします。分数を含む式と平方根も確認します。

$$
d=3\cos 30^\circ+4\sin 30^\circ\approx 4.60\,\mathrm{A}
$$

$$
\sqrt{\alpha^2+\beta^2}=\sqrt{3^2+4^2}=5\,\mathrm{A}
$$

## 変数一覧

| 変数 | 意味 | 単位 |
| :--- | :--- | ---: |
| $\alpha$ | 固定座標の成分 | A |
| $\beta$ | 固定座標の成分 | A |
| $\theta$ | 電気角 | rad |
| $d, q$ | 回転座標の成分 | A |

## Pythonで計算

角度をラジアンに変換して計算します。

```python
import math

def park(alpha, beta, theta):
    d = alpha * math.cos(theta) + beta * math.sin(theta)
    q = -alpha * math.sin(theta) + beta * math.cos(theta)
    return d, q

print(park(3.0, 4.0, math.radians(30)))
```

## メモ

文章中の **強調**、*斜体*、`theta` の表示を確認します。

- 入力値を確認する
- 角度の単位を確認する
- 変換結果を確認する

1. Clarke変換を行う
2. Park変換を行う
3. 結果を記録する

---

最後の段落です。区切り線と本文の間隔を確認できます。
